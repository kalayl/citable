-- Rate limiter table for Postgres-backed admission control.
-- Used when Upstash Redis is not configured but Postgres is available.
-- Fixed 1-minute window, 5 requests per IP per window.
CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  window_start BIGINT NOT NULL
);

-- Opportunistic cleanup function (called on each admission check).
-- Deletes expired windows (older than 1 minute) and returns nothing.
CREATE OR REPLACE FUNCTION cleanup_rate_limits(_now BIGINT) RETURNS void AS $$
BEGIN
  DELETE FROM rate_limits WHERE window_start < _now - 60000;
END;
$$ LANGUAGE plpgsql;
