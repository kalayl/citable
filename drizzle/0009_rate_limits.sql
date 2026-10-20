-- Rate limiter table for Postgres-backed admission control.
-- Used when Upstash Redis is not configured but Postgres is available.
-- Fixed 1-minute window, 5 requests per IP per window.
-- Safety properties:
--   atomic concurrency via INSERT ... ON CONFLICT row-level lock
--   durable quota persisted in table (survives restarts)
--   trusted identity from Vercel x-vercel-forwarded-for + isIP() validation
--   UTC epoch milliseconds for window boundaries
--   bounded cleanup (max 100 rows per call) prevents unbounded scans
--   fail-closed on any error (returns 503 to client)

BEGIN;

CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  window_start BIGINT NOT NULL
);

-- Bounded opportunistic cleanup (max 100 rows per call) to prevent unbounded scans.
-- Called on each admission check; deletes expired windows older than 1 minute.
CREATE OR REPLACE FUNCTION cleanup_rate_limits(_now BIGINT) RETURNS void AS $$
BEGIN
  DELETE FROM rate_limits
  WHERE ctid IN (
    SELECT ctid FROM rate_limits
    WHERE window_start < _now - 60000
    LIMIT 100
  );
END;
$$ LANGUAGE plpgsql;

COMMIT;
