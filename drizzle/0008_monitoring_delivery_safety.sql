BEGIN;
CREATE TABLE public.monitoring_email_budgets(day date PRIMARY KEY,units integer NOT NULL);
CREATE TABLE public.monitoring_delivery_attempts(id text PRIMARY KEY,outbox_id text NOT NULL,owner text NOT NULL,project_id text NOT NULL,day date NOT NULL,status text NOT NULL,provider_id text,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.monitoring_unsubscribe_capabilities(hash text PRIMARY KEY,project_id text NOT NULL,owner text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.monitoring_mail_claim(p_attempt text,p_cap integer,p_hash text) RETURNS TABLE(id text,email text,project_id text,owner text) LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE selected record;d date:=(now() AT TIME ZONE 'UTC')::date;n integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('monitoring:email-dispatch',0));
 SELECT units INTO n FROM public.monitoring_email_budgets WHERE day=d;
 IF p_cap<1 OR p_cap>100 OR coalesce(n,0)>=p_cap THEN RETURN;END IF;
 SELECT o.id,p.email,p.project_id,p.owner INTO selected FROM public.monitoring_notification_outbox o JOIN public.monitoring_notification_preferences p ON p.project_id=o.project_id AND p.owner=o.owner WHERE o.status='held' AND p.opt_in ORDER BY o.created_at LIMIT 1 FOR UPDATE OF o,p SKIP LOCKED;
 IF NOT FOUND THEN RETURN;END IF;
 INSERT INTO public.monitoring_email_budgets(day,units) VALUES(d,1) ON CONFLICT(day) DO UPDATE SET units=monitoring_email_budgets.units+1;
 INSERT INTO public.monitoring_delivery_attempts(id,outbox_id,owner,project_id,day,status) VALUES(p_attempt,selected.id,selected.owner,selected.project_id,d,'sending');
 INSERT INTO public.monitoring_unsubscribe_capabilities(hash,project_id,owner) VALUES(p_hash,selected.project_id,selected.owner);
 UPDATE public.monitoring_notification_outbox o SET status='sending',dispatch_at=now(),lease_until=now()+interval '1 minute' WHERE o.id=selected.id;
 RETURN QUERY SELECT selected.id::text,selected.email::text,selected.project_id::text,selected.owner::text;
END $$;
CREATE OR REPLACE FUNCTION public.monitoring_retention(p_days integer,p_limit integer,p_owner text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_days<7 OR p_days>365 OR p_limit<1 OR p_limit>100 THEN RAISE EXCEPTION 'invalid bounded retention';END IF;
 WITH candidates AS (SELECT r.id FROM public.monitoring_runs r WHERE r.created_at<now()-p_days*interval '1 day' AND (p_owner IS NULL OR r.owner=p_owner) AND public.monitoring_terminal(r.id,r.project_id,r.owner) AND NOT EXISTS(SELECT 1 FROM public.monitoring_jobs j WHERE j.run_id=r.id AND j.lease_until>now()) AND NOT EXISTS(SELECT 1 FROM public.monitoring_notification_outbox o WHERE o.run_id=r.id AND o.status='sending' AND o.lease_until>now()) ORDER BY r.created_at LIMIT p_limit FOR UPDATE SKIP LOCKED),removed AS (DELETE FROM public.monitoring_runs r USING candidates c WHERE r.id=c.id RETURNING r.id) SELECT count(*) INTO n FROM removed;RETURN n;
END $$;
COMMIT;
