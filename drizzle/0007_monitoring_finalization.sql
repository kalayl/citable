BEGIN;
CREATE FUNCTION public.monitoring_finalized_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM public.monitoring_runs WHERE id=OLD.run_id FOR UPDATE;
 IF NEW.status IN ('queued','submitting','submitted','collecting') AND EXISTS(SELECT 1 FROM public.monitoring_experiments WHERE baseline_run_id=OLD.run_id OR post_run_id=OLD.run_id) THEN RAISE EXCEPTION 'experiment evidence cannot reopen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER monitoring_finalized_job BEFORE UPDATE OF status ON public.monitoring_jobs FOR EACH ROW EXECUTE FUNCTION public.monitoring_finalized_guard();
CREATE FUNCTION public.monitoring_experiment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM public.monitoring_runs WHERE id IN (NEW.baseline_run_id,NEW.post_run_id) ORDER BY id FOR UPDATE;
 IF NOT public.monitoring_terminal(NEW.baseline_run_id,NEW.project_id,NEW.owner) OR (NEW.post_run_id IS NOT NULL AND NOT public.monitoring_terminal(NEW.post_run_id,NEW.project_id,NEW.owner)) THEN RAISE EXCEPTION 'terminal finalized evidence required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER monitoring_experiment_finalized BEFORE INSERT OR UPDATE ON public.monitoring_experiments FOR EACH ROW EXECUTE FUNCTION public.monitoring_experiment_guard();
COMMIT;
