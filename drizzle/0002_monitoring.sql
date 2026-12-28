-- Additive monitoring only. Apply to backed-up staging after 0000/0001; never a live auto-migration.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS visibility_projects_id_owner ON visibility_projects(id,owner);
CREATE TABLE monitoring_runs (
 id text PRIMARY KEY, project_id text NOT NULL, owner text NOT NULL, idempotency_key text NOT NULL,
 status text NOT NULL DEFAULT 'queued', snapshot jsonb NOT NULL, planned integer NOT NULL CHECK(planned BETWEEN 1 AND 60),
 reserved_micros bigint NOT NULL DEFAULT 0 CHECK(reserved_micros>=0), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(project_id,owner) REFERENCES visibility_projects(id,owner) ON DELETE CASCADE,
 UNIQUE(project_id,idempotency_key), UNIQUE(id,project_id,owner)
);
CREATE INDEX monitoring_runs_owner ON monitoring_runs(owner,project_id,created_at);
CREATE TABLE monitoring_jobs (
 id text PRIMARY KEY, run_id text NOT NULL, project_id text NOT NULL, owner text NOT NULL,
 input jsonb NOT NULL, surface text NOT NULL CHECK(surface IN ('chatgpt_search','perplexity_search','google_ai_overview')),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','submitting','submitted','collecting','ok','partial','no_overview','search_not_triggered','failed','uncertain_submission','expired','blocked_access')),
 due_at timestamptz NOT NULL DEFAULT now(), deadline_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 lease_token text, lease_until timestamptz, snapshot_id text, request jsonb, polls integer NOT NULL DEFAULT 0,
 last_error text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(run_id,project_id,owner) REFERENCES monitoring_runs(id,project_id,owner) ON DELETE CASCADE,
 UNIQUE(id,run_id,project_id,owner)
);
CREATE INDEX monitoring_jobs_due ON monitoring_jobs(status,due_at,lease_until);
CREATE UNIQUE INDEX monitoring_jobs_unit ON monitoring_jobs(run_id,surface,(input->>'promptVersion'),(input->>'repeat'));
CREATE TABLE monitoring_attempts (
 id text PRIMARY KEY, job_id text NOT NULL REFERENCES monitoring_jobs(id) ON DELETE CASCADE,
 operation text NOT NULL CHECK(operation IN ('submit','poll')), status text NOT NULL, receipt jsonb,
 started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE TABLE monitoring_evidence (
 job_id text PRIMARY KEY, run_id text NOT NULL, project_id text NOT NULL, owner text NOT NULL,
 observation jsonb NOT NULL, raw text NOT NULL CHECK(octet_length(raw)<=1000000), raw_sha256 text NOT NULL CHECK(length(raw_sha256)=64),
 parser_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(job_id,run_id,project_id,owner) REFERENCES monitoring_jobs(id,run_id,project_id,owner) ON DELETE CASCADE
);
CREATE FUNCTION monitoring_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'monitoring evidence and snapshots are immutable'; END $$;
CREATE TRIGGER monitoring_evidence_immutable BEFORE UPDATE ON monitoring_evidence FOR EACH ROW EXECUTE FUNCTION monitoring_immutable();
CREATE FUNCTION monitoring_snapshot_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.owner<>OLD.owner OR NEW.project_id<>OLD.project_id OR NEW.planned<>OLD.planned OR NEW.reserved_micros<>OLD.reserved_micros THEN RAISE EXCEPTION 'run snapshot immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER monitoring_run_snapshot BEFORE UPDATE ON monitoring_runs FOR EACH ROW EXECUTE FUNCTION monitoring_snapshot_immutable();
CREATE TABLE monitoring_budgets (scope text NOT NULL, day date NOT NULL, units integer NOT NULL CHECK(units>=0), reserved_micros bigint NOT NULL CHECK(reserved_micros>=0), PRIMARY KEY(scope,day));
CREATE TABLE monitoring_schedules (
 project_id text PRIMARY KEY, owner text NOT NULL, enabled boolean NOT NULL DEFAULT false, next_run_at timestamptz NOT NULL DEFAULT now()+interval '1 day',
 last_run_id text, last_error text, lease_token text, lease_until timestamptz,
 FOREIGN KEY(project_id,owner) REFERENCES visibility_projects(id,owner) ON DELETE CASCADE
);
CREATE TABLE monitoring_cron_receipts (id text PRIMARY KEY, status text NOT NULL, jobs integer NOT NULL DEFAULT 0, schedules integer NOT NULL DEFAULT 0, error_code text, release_sha text, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz);
CREATE TABLE monitoring_parser_reviews (
 id text PRIMARY KEY, job_id text NOT NULL REFERENCES monitoring_jobs(id) ON DELETE CASCADE, owner text NOT NULL,
 parser_version text NOT NULL, flags jsonb NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','rejected')),
 human_note text, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(job_id,parser_version)
);
-- One statement invokes an all-or-nothing transaction function. Serialize all three budget scopes
-- in one global UTC-day lock. Quota failures reserve nothing, never partially update counters.
CREATE FUNCTION monitoring_enqueue(p_id text,p_project text,p_owner text,p_key text,p_snapshot jsonb,p_units jsonb,p_caps jsonb)
RETURNS TABLE(id text,status text) LANGUAGE plpgsql AS $$
DECLARE n integer; micros bigint; s text; used monitoring_budgets%ROWTYPE; d date := (now() AT TIME ZONE 'UTC')::date; prior monitoring_runs%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('monitoring:enqueue:'||d::text,0));
 PERFORM 1 FROM visibility_projects WHERE visibility_projects.id=p_project AND owner=p_owner FOR KEY SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO prior FROM monitoring_runs WHERE project_id=p_project AND idempotency_key=p_key AND owner=p_owner;
 IF FOUND THEN RETURN QUERY SELECT prior.id,prior.status; RETURN; END IF;
 n := jsonb_array_length(p_units); micros := n*(p_caps->>'requestMicros')::bigint;
 IF n<1 OR n>60 OR micros<1 THEN RAISE EXCEPTION 'invalid bounded panel'; END IF;
 FOREACH s IN ARRAY ARRAY['global','provider:brightdata','tenant:'||p_owner] LOOP
  SELECT * INTO used FROM monitoring_budgets WHERE scope=s AND day=d;
  IF coalesce(used.units,0)+n > (p_caps->>'dailyUnits')::integer OR coalesce(used.reserved_micros,0)+micros > (p_caps->>'dailyMicros')::bigint THEN
   RETURN QUERY SELECT p_id,'budget_exhausted'::text; RETURN;
  END IF;
 END LOOP;
 INSERT INTO monitoring_runs(id,project_id,owner,idempotency_key,snapshot,planned,reserved_micros) VALUES(p_id,p_project,p_owner,p_key,p_snapshot,n,micros);
 FOREACH s IN ARRAY ARRAY['global','provider:brightdata','tenant:'||p_owner] LOOP
  INSERT INTO monitoring_budgets(scope,day,units,reserved_micros) VALUES(s,d,n,micros)
  ON CONFLICT(scope,day) DO UPDATE SET units=monitoring_budgets.units+n,reserved_micros=monitoring_budgets.reserved_micros+micros;
 END LOOP;
 INSERT INTO monitoring_jobs(id,run_id,project_id,owner,input,surface)
 SELECT p_id||':'||ordinality,p_id,p_project,p_owner,value,value->>'surface' FROM jsonb_array_elements(p_units) WITH ORDINALITY;
 RETURN QUERY SELECT p_id,'queued'::text;
END $$;
-- Global + provider concurrency share one conservative ceiling, with a per-tenant ceiling.
CREATE FUNCTION monitoring_claim(p_token text,p_global integer,p_tenant integer)
RETURNS SETOF monitoring_jobs LANGUAGE plpgsql AS $$
DECLARE candidate monitoring_jobs%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('monitoring:claim',0));
 UPDATE monitoring_jobs SET status='uncertain_submission',last_error='submission_lease_expired',lease_token=NULL,lease_until=NULL WHERE status='submitting' AND lease_until<now();
 UPDATE monitoring_jobs SET status='expired',last_error='deadline_or_poll_limit',lease_token=NULL,lease_until=NULL WHERE status IN ('queued','submitted','collecting') AND (deadline_at<now() OR polls>=48) AND (lease_until IS NULL OR lease_until<now());
 IF p_global<1 OR p_global>5 OR p_tenant<1 OR p_tenant>2 OR (SELECT count(*) FROM monitoring_jobs WHERE lease_until>now())>=p_global THEN RETURN; END IF;
 SELECT * INTO candidate FROM monitoring_jobs j WHERE status IN ('queued','submitted','collecting') AND due_at<=now() AND (lease_until IS NULL OR lease_until<now())
 AND (SELECT count(*) FROM monitoring_jobs active WHERE active.owner=j.owner AND active.lease_until>now())<p_tenant ORDER BY due_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF FOUND THEN RETURN QUERY UPDATE monitoring_jobs SET lease_token=p_token,lease_until=now()+interval '90 seconds' WHERE monitoring_jobs.id=candidate.id RETURNING *; END IF;
END $$;
COMMIT;
