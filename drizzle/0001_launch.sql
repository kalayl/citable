-- 0001_launch.sql — Launch safety + visibility projects migration
-- Back up database before applying. Review after on staging.

-- The previous migration did not create snapshots or schedules. Create baseline
-- tables first so clean installs and already-provisioned databases both work.
CREATE TABLE IF NOT EXISTS audit_snapshots (id text PRIMARY KEY, domain text NOT NULL, overall_score integer NOT NULL, category_scores jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS scheduled_audits (id text PRIMARY KEY, domain text NOT NULL, email text, frequency text NOT NULL DEFAULT 'weekly', last_audit_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), active integer NOT NULL DEFAULT 1);

-- Tenant ownership for existing tables
ALTER TABLE audit_snapshots ADD COLUMN IF NOT EXISTS owner text;
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS owner text;
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS next_run_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS lease_until timestamptz;
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS lease_token text;
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS last_error text;
ALTER TABLE scheduled_audits ADD COLUMN IF NOT EXISTS alert_opt_in integer NOT NULL DEFAULT 0;

-- Disable unowned legacy schedules (cannot safely assign owners)
UPDATE scheduled_audits SET active = 0 WHERE owner IS NULL;

-- Indexes for tenant queries
CREATE INDEX IF NOT EXISTS audit_snapshots_owner_domain ON audit_snapshots(owner, domain, created_at);
CREATE INDEX IF NOT EXISTS scheduled_audits_owner_domain ON scheduled_audits(owner, domain);

-- Visibility projects (authenticated, tenant-scoped)
CREATE TABLE IF NOT EXISTS visibility_projects (
  id text PRIMARY KEY,
  owner text NOT NULL,
  config jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visibility_projects_owner ON visibility_projects(owner);

-- Visibility runs (idempotent, tenant-scoped)
CREATE TABLE IF NOT EXISTS visibility_runs (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES visibility_projects(id) ON DELETE CASCADE,
  owner text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS visibility_runs_owner_project ON visibility_runs(owner, project_id, created_at);

-- Daily budget tracking (fail-closed)
CREATE TABLE IF NOT EXISTS visibility_budgets (
  id text PRIMARY KEY,
  requests integer NOT NULL DEFAULT 0,
  reserved_micros integer NOT NULL DEFAULT 0
);

-- Learning records (feedback, experiments)
CREATE TABLE IF NOT EXISTS learning_records (
  id text PRIMARY KEY,
  owner text NOT NULL,
  project_id text NOT NULL REFERENCES visibility_projects(id) ON DELETE CASCADE,
  run_id text NOT NULL REFERENCES visibility_runs(id) ON DELETE CASCADE,
  kind text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS learning_records_owner ON learning_records(owner, project_id);
-- Remove duplicate owner/domain schedules before installing unique constraint.
DELETE FROM scheduled_audits a USING scheduled_audits b WHERE a.owner IS NOT NULL AND a.owner = b.owner AND a.domain = b.domain AND a.id > b.id;
CREATE UNIQUE INDEX IF NOT EXISTS scheduled_audits_owner_domain_unique ON scheduled_audits(owner, domain);
CREATE TABLE IF NOT EXISTS shared_reports (token text PRIMARY KEY, owner text NOT NULL, domain text NOT NULL, report jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS shared_reports_owner ON shared_reports(owner);
CREATE TABLE IF NOT EXISTS product_events (id text PRIMARY KEY, session_id text NOT NULL, event text NOT NULL, attribution jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS product_events_session_time ON product_events(session_id, created_at);
