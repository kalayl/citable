BEGIN;
ALTER TABLE public.monitoring_notification_outbox ADD COLUMN lease_until timestamptz;
ALTER TABLE public.monitoring_notification_outbox ADD COLUMN dispatch_at timestamptz;
CREATE TABLE public.monitoring_operation_receipts(id text PRIMARY KEY,kind text NOT NULL,owner text,status text NOT NULL,data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.monitoring_reconciliations(id text PRIMARY KEY,job_id text NOT NULL REFERENCES public.monitoring_jobs(id) ON DELETE CASCADE,owner text NOT NULL,receipt_reference text NOT NULL,reported_micros bigint CHECK(reported_micros>=0),note text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(job_id,receipt_reference));
CREATE FUNCTION public.monitoring_retention(p_days integer,p_limit integer,p_owner text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_days<7 OR p_days>365 OR p_limit<1 OR p_limit>100 THEN RAISE EXCEPTION 'invalid bounded retention'; END IF;
 WITH candidates AS (SELECT r.id FROM public.monitoring_runs r WHERE r.created_at<now()-p_days*interval '1 day' AND (p_owner IS NULL OR r.owner=p_owner) AND public.monitoring_terminal(r.id,r.project_id,r.owner) AND NOT EXISTS(SELECT 1 FROM public.monitoring_jobs j WHERE j.run_id=r.id AND j.lease_until>now()) ORDER BY r.created_at LIMIT p_limit FOR UPDATE SKIP LOCKED),removed AS (DELETE FROM public.monitoring_runs r USING candidates c WHERE r.id=c.id RETURNING r.id) SELECT count(*) INTO n FROM removed;
 RETURN n;
END $$;
COMMIT;
