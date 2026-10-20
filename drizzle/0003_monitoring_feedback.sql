BEGIN;
CREATE TABLE monitoring_experiments (
 id text PRIMARY KEY,owner text NOT NULL,project_id text NOT NULL,baseline_run_id text NOT NULL,post_run_id text,
 hypothesis text NOT NULL,rollback text NOT NULL,change_note text,human_approved boolean NOT NULL DEFAULT false,
 comparison jsonb,created_at timestamptz NOT NULL DEFAULT now(),recorded_at timestamptz,
 FOREIGN KEY(project_id,owner) REFERENCES visibility_projects(id,owner) ON DELETE CASCADE,
 FOREIGN KEY(baseline_run_id,project_id,owner) REFERENCES monitoring_runs(id,project_id,owner) ON DELETE CASCADE,
 FOREIGN KEY(post_run_id,project_id,owner) REFERENCES monitoring_runs(id,project_id,owner) ON DELETE CASCADE
);
CREATE TABLE monitoring_notification_preferences (
 project_id text PRIMARY KEY,owner text NOT NULL,email text NOT NULL,opt_in boolean NOT NULL DEFAULT false,
 unsubscribe_hash text NOT NULL UNIQUE,consented_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(project_id,owner) REFERENCES visibility_projects(id,owner) ON DELETE CASCADE
);
CREATE TABLE monitoring_notification_outbox (
 id text PRIMARY KEY,owner text NOT NULL,project_id text NOT NULL,run_id text NOT NULL,kind text NOT NULL,
 status text NOT NULL DEFAULT 'held' CHECK(status IN ('held','cancelled','sending','sent','failed','uncertain')),
 payload jsonb NOT NULL,provider_id text,last_error text,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(run_id,project_id,owner) REFERENCES monitoring_runs(id,project_id,owner) ON DELETE CASCADE,
 UNIQUE(run_id,kind)
);
COMMIT;
