-- Separate additive body. Frozen initial migrations and ledger are not modified.
CREATE TABLE public.audit_tracking_schema (version text PRIMARY KEY, ddl_sha256 text NOT NULL);
ALTER TABLE public.audit_snapshots ADD CONSTRAINT audit_snapshots_native_reference UNIQUE(id,owner,domain);
CREATE TABLE public.audit_validation_records (
 id text PRIMARY KEY, owner text NOT NULL, domain text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('capture_request','capture_completed','capture_failed','intervention','comparison','owner_feedback','validation_plan','quality_evaluation','fix_evaluation','ai_trial_plan','ai_trial_analysis','evidence_receipt','pilot_evaluation')),
 baseline_snapshot_id text, post_snapshot_id text, request_id text, intervention_id text, supersedes_id text,
 request_key text, payload_sha256 text, data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=65536),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,owner,domain),
 FOREIGN KEY(baseline_snapshot_id,owner,domain) REFERENCES public.audit_snapshots(id,owner,domain) ON DELETE RESTRICT,
 FOREIGN KEY(post_snapshot_id,owner,domain) REFERENCES public.audit_snapshots(id,owner,domain) ON DELETE RESTRICT,
 FOREIGN KEY(request_id,owner,domain) REFERENCES public.audit_validation_records(id,owner,domain) ON DELETE RESTRICT,
 FOREIGN KEY(intervention_id,owner,domain) REFERENCES public.audit_validation_records(id,owner,domain) ON DELETE RESTRICT,
 FOREIGN KEY(supersedes_id,owner,domain) REFERENCES public.audit_validation_records(id,owner,domain) ON DELETE RESTRICT,
 CHECK(kind<>'capture_request' OR (request_key IS NOT NULL AND payload_sha256 ~ '^[a-f0-9]{64}$' AND request_id IS NULL)),
 CHECK(kind NOT IN ('capture_completed','capture_failed') OR request_id IS NOT NULL),
 CHECK(kind<>'capture_completed' OR post_snapshot_id IS NOT NULL),
 CHECK(kind<>'capture_failed' OR post_snapshot_id IS NULL),
 CHECK(kind<>'intervention' OR baseline_snapshot_id IS NOT NULL),
 CHECK(kind<>'comparison' OR (baseline_snapshot_id IS NOT NULL AND post_snapshot_id IS NOT NULL AND intervention_id IS NOT NULL AND baseline_snapshot_id<>post_snapshot_id))
);
CREATE UNIQUE INDEX audit_capture_admission ON public.audit_validation_records(owner,domain,request_key) WHERE kind='capture_request';
CREATE UNIQUE INDEX audit_capture_terminal ON public.audit_validation_records(request_id) WHERE kind IN ('capture_completed','capture_failed');
CREATE UNIQUE INDEX audit_pair_once ON public.audit_validation_records(intervention_id,post_snapshot_id) WHERE kind='comparison';
CREATE INDEX audit_validation_owner_history ON public.audit_validation_records(owner,domain,created_at DESC,id DESC);
CREATE INDEX audit_validation_baseline ON public.audit_validation_records(baseline_snapshot_id);
CREATE INDEX audit_validation_post ON public.audit_validation_records(post_snapshot_id);
CREATE INDEX audit_validation_intervention ON public.audit_validation_records(intervention_id);
CREATE INDEX audit_validation_supersedes ON public.audit_validation_records(supersedes_id);
CREATE FUNCTION public.audit_native_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'native audit evidence immutable'; END $$;
CREATE TRIGGER audit_snapshot_immutable BEFORE UPDATE OR DELETE ON public.audit_snapshots FOR EACH ROW EXECUTE FUNCTION public.audit_native_immutable();
CREATE TRIGGER audit_snapshot_no_truncate BEFORE TRUNCATE ON public.audit_snapshots FOR EACH STATEMENT EXECUTE FUNCTION public.audit_native_immutable();
CREATE TRIGGER audit_validation_immutable BEFORE UPDATE OR DELETE ON public.audit_validation_records FOR EACH ROW EXECUTE FUNCTION public.audit_native_immutable();
CREATE TRIGGER audit_validation_no_truncate BEFORE TRUNCATE ON public.audit_validation_records FOR EACH STATEMENT EXECUTE FUNCTION public.audit_native_immutable();
CREATE FUNCTION public.audit_native_reference_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE ref public.audit_validation_records; snap public.audit_snapshots;
BEGIN
 IF NEW.request_id IS NOT NULL THEN
  SELECT * INTO ref FROM public.audit_validation_records WHERE id=NEW.request_id AND owner=NEW.owner AND domain=NEW.domain FOR UPDATE;
  IF NOT FOUND OR ref.kind<>'capture_request' OR ref.created_at>NEW.created_at THEN RAISE EXCEPTION 'invalid capture reference'; END IF;
  IF EXISTS(SELECT 1 FROM public.audit_validation_records WHERE request_id=ref.id AND kind IN ('capture_completed','capture_failed')) THEN RAISE EXCEPTION 'capture already terminal'; END IF;
 END IF;
 IF NEW.intervention_id IS NOT NULL THEN
  SELECT * INTO ref FROM public.audit_validation_records WHERE id=NEW.intervention_id AND owner=NEW.owner AND domain=NEW.domain;
  IF NOT FOUND OR ref.kind<>'intervention' OR ref.baseline_snapshot_id IS DISTINCT FROM NEW.baseline_snapshot_id THEN RAISE EXCEPTION 'invalid intervention reference'; END IF;
 END IF;
 IF NEW.kind='capture_completed' THEN
  SELECT * INTO snap FROM public.audit_snapshots WHERE id=NEW.post_snapshot_id AND owner=NEW.owner AND domain=NEW.domain;
  IF NOT FOUND OR snap.result->'trackingCapture'->>'requestId' IS DISTINCT FROM NEW.request_id THEN RAISE EXCEPTION 'snapshot capture mismatch'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_native_reference_guard BEFORE INSERT ON public.audit_validation_records FOR EACH ROW EXECUTE FUNCTION public.audit_native_reference_guard();
-- Invoker rights, no SECURITY DEFINER. One statement/transaction terminalizes an
-- already committed admission, inserting a snapshot only after its locked check.
CREATE FUNCTION public.audit_native_finish(p_request text,p_owner text,p_domain text,p_snapshot text,p_result jsonb,p_failure jsonb) RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.audit_validation_records;
BEGIN
 SELECT * INTO r FROM public.audit_validation_records WHERE id=p_request AND owner=p_owner AND domain=p_domain AND kind='capture_request' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'capture not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.audit_validation_records WHERE request_id=p_request AND kind IN ('capture_completed','capture_failed')) THEN RETURN 'already_terminal'; END IF;
 IF p_result IS NOT NULL THEN
  IF p_result->'trackingCapture'->>'requestId' IS DISTINCT FROM p_request OR p_result->>'domain' IS DISTINCT FROM p_domain THEN RAISE EXCEPTION 'capture payload mismatch'; END IF;
  INSERT INTO public.audit_snapshots(id,owner,domain,overall_score,category_scores,result) VALUES(p_snapshot,p_owner,p_domain,(p_result->>'overallScore')::integer,(SELECT jsonb_object_agg(c->>'key',c->'score') FROM jsonb_array_elements(p_result->'categories') c),p_result);
  INSERT INTO public.audit_validation_records(id,owner,domain,kind,request_id,post_snapshot_id,data) VALUES(p_snapshot||':completed',p_owner,p_domain,'capture_completed',p_request,p_snapshot,jsonb_build_object('schemaVersion','native-tracking-v1','resultDigest',md5(p_result::text),'digestAlgorithm','md5','canonicalization','postgres-jsonb-text-v1'));
  RETURN 'completed';
 END IF;
 INSERT INTO public.audit_validation_records(id,owner,domain,kind,request_id,data) VALUES(p_request||':failed',p_owner,p_domain,'capture_failed',p_request,jsonb_build_object('schemaVersion','native-tracking-v1','state','UNKNOWN','failure',p_failure));
 RETURN 'failed';
END $$;
REVOKE ALL ON FUNCTION public.audit_native_finish(text,text,text,text,jsonb,jsonb) FROM PUBLIC;
CREATE TABLE public.audit_native_upgrade_ledger (id text PRIMARY KEY,ddl_sha256 text NOT NULL,descriptor_sha256 text NOT NULL,backup_sha256 text NOT NULL,restore_proof_sha256 text NOT NULL,target_fingerprint text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now(),authorization_id text UNIQUE,baseline_sha256 text,security_proof_sha256 text,review_sha256 text);
