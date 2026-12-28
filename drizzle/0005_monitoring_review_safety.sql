BEGIN;
CREATE TABLE public.monitoring_dispatch_budgets (scope text NOT NULL,day date NOT NULL,units integer NOT NULL,reserved_micros bigint NOT NULL,PRIMARY KEY(scope,day));
CREATE TABLE public.monitoring_dispatch_receipts (job_id text PRIMARY KEY REFERENCES public.monitoring_jobs(id) ON DELETE CASCADE,attempt_id text NOT NULL,day date NOT NULL,reserved_micros bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.monitoring_customer_feedback (id text PRIMARY KEY,job_id text NOT NULL REFERENCES public.monitoring_jobs(id) ON DELETE CASCADE,owner text NOT NULL,parser_version text NOT NULL,flag text NOT NULL,note text NOT NULL,feedback_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(job_id,owner,feedback_hash));
CREATE FUNCTION public.monitoring_dispatch(p_job text,p_lease text,p_attempt text,p_cost bigint,p_daily_units integer,p_daily_micros bigint)
RETURNS text LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE j public.monitoring_jobs%ROWTYPE;r public.monitoring_runs%ROWTYPE;s text;used public.monitoring_dispatch_budgets%ROWTYPE;d date:=(now() AT TIME ZONE 'UTC')::date;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('monitoring:dispatch:'||d::text,0));
 SELECT * INTO j FROM public.monitoring_jobs WHERE id=p_job AND lease_token=p_lease AND lease_until>now() AND status='queued' FOR UPDATE;
 IF NOT FOUND THEN RETURN 'stale'; END IF;
 IF EXISTS(SELECT 1 FROM public.monitoring_dispatch_receipts WHERE job_id=p_job) THEN RETURN 'already_authorized'; END IF;
 SELECT * INTO r FROM public.monitoring_runs WHERE id=j.run_id;
 IF p_cost<1 OR p_daily_units<1 OR p_daily_micros<1 OR p_cost>r.reserved_micros/r.planned THEN
  UPDATE public.monitoring_jobs SET status='failed',last_error='cost_bound_changed',lease_token=NULL,lease_until=NULL WHERE id=p_job;RETURN 'cost_bound_changed';
 END IF;
 FOREACH s IN ARRAY ARRAY['global','provider:brightdata','tenant:'||j.owner] LOOP
  SELECT * INTO used FROM public.monitoring_dispatch_budgets WHERE scope=s AND day=d;
  IF coalesce(used.units,0)+1>p_daily_units OR coalesce(used.reserved_micros,0)+p_cost>p_daily_micros THEN
   UPDATE public.monitoring_jobs SET last_error='dispatch_budget_exhausted',due_at=now()+interval '1 hour',lease_token=NULL,lease_until=NULL WHERE id=p_job;RETURN 'budget_exhausted';
  END IF;
 END LOOP;
 FOREACH s IN ARRAY ARRAY['global','provider:brightdata','tenant:'||j.owner] LOOP
  INSERT INTO public.monitoring_dispatch_budgets(scope,day,units,reserved_micros) VALUES(s,d,1,p_cost) ON CONFLICT(scope,day) DO UPDATE SET units=monitoring_dispatch_budgets.units+1,reserved_micros=monitoring_dispatch_budgets.reserved_micros+p_cost;
 END LOOP;
 INSERT INTO public.monitoring_dispatch_receipts(job_id,attempt_id,day,reserved_micros) VALUES(p_job,p_attempt,d,p_cost);
 UPDATE public.monitoring_jobs SET status='submitting' WHERE id=p_job;
 INSERT INTO public.monitoring_attempts(id,job_id,operation,status) VALUES(p_attempt,p_job,'submit','started');
 RETURN 'authorized';
END $$;
CREATE FUNCTION public.monitoring_terminal(p_run text,p_project text,p_owner text) RETURNS boolean LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM public.monitoring_runs r WHERE r.id=p_run AND r.project_id=p_project AND r.owner=p_owner AND r.status IN ('complete','partial') AND NOT EXISTS(SELECT 1 FROM public.monitoring_jobs j WHERE j.run_id=r.id AND j.status IN ('queued','submitting','submitted','collecting')));
$$;
COMMIT;
