-- 0001_launch.sql — Launch safety + visibility projects migration
-- Back up database before applying. Review after on staging.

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
