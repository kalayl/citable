BEGIN;
CREATE FUNCTION monitoring_job_input_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.input IS DISTINCT FROM OLD.input OR NEW.surface<>OLD.surface OR NEW.owner<>OLD.owner OR NEW.project_id<>OLD.project_id OR NEW.run_id<>OLD.run_id THEN RAISE EXCEPTION 'monitoring job input immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER monitoring_job_snapshot BEFORE UPDATE ON monitoring_jobs FOR EACH ROW EXECUTE FUNCTION monitoring_job_input_immutable();
COMMIT;
