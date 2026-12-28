/**
 * Storage for watched sites. Its tables are its own, are only ever added to, and are created on first use,
 * so a new copy of the service works without a separate setup step.
 */
import { appDatabaseUrl, getAppPool } from "@/db/transport";

export type Row = Record<string, any>;
export type Runner = (text: string, params?: unknown[]) => Promise<{ rows: Row[] }>;
export class StoreUnavailable extends Error {}

const VERSION = 4;
const TABLES = `
CREATE TABLE IF NOT EXISTS watches (
  id text PRIMARY KEY, domain text NOT NULL, frequency text NOT NULL, email text, email_confirmed_at timestamptz,
  state jsonb, fail_count integer NOT NULL DEFAULT 0, last_error text, last_run_at timestamptz, next_run_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz, seen_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS watches_due ON watches(next_run_at);
CREATE INDEX IF NOT EXISTS watches_domain ON watches(domain);
CREATE TABLE IF NOT EXISTS watch_checks (
  watch_id text NOT NULL REFERENCES watches(id) ON DELETE CASCADE, at timestamptz NOT NULL DEFAULT now(), status text NOT NULL, headline text NOT NULL,
  PRIMARY KEY (watch_id, at));
CREATE TABLE IF NOT EXISTS watch_events (
  id text PRIMARY KEY, watch_id text NOT NULL REFERENCES watches(id) ON DELETE CASCADE, at timestamptz NOT NULL DEFAULT now(), changes jsonb NOT NULL,
  urgent boolean NOT NULL, email_tries integer NOT NULL DEFAULT 0, emailed_at timestamptz);
CREATE INDEX IF NOT EXISTS watch_events_watch ON watch_events(watch_id, at);
CREATE INDEX IF NOT EXISTS watch_events_unsent ON watch_events(at) WHERE urgent AND emailed_at IS NULL;
CREATE TABLE IF NOT EXISTS watch_mail (address_hash text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS watch_mail_at ON watch_mail(at);
ALTER TABLE watches ADD COLUMN IF NOT EXISTS visits_at timestamptz;
ALTER TABLE watches ADD COLUMN IF NOT EXISTS mentions jsonb;
ALTER TABLE watches ADD COLUMN IF NOT EXISTS ask_at timestamptz;
ALTER TABLE watches ADD COLUMN IF NOT EXISTS ask_note text;
CREATE TABLE IF NOT EXISTS ai_answers (
  id text PRIMARY KEY, watch_id text NOT NULL REFERENCES watches(id) ON DELETE CASCADE, day date NOT NULL DEFAULT current_date, engine text NOT NULL, question text NOT NULL,
  named boolean NOT NULL, linked boolean NOT NULL, rivals jsonb NOT NULL DEFAULT '[]', sources jsonb NOT NULL DEFAULT '[]', extract text NOT NULL);
CREATE INDEX IF NOT EXISTS ai_answers_watch ON ai_answers(watch_id, day);
CREATE TABLE IF NOT EXISTS ai_visits (
  watch_id text NOT NULL REFERENCES watches(id) ON DELETE CASCADE, day date NOT NULL, token text NOT NULL, real integer NOT NULL DEFAULT 0, refused integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0, other_name integer NOT NULL DEFAULT 0, unproven integer NOT NULL DEFAULT 0, refused_pages jsonb NOT NULL DEFAULT '[]', PRIMARY KEY (watch_id, day, token));
CREATE TABLE IF NOT EXISTS ai_spend (day date NOT NULL, feature text NOT NULL, usd numeric(12,6) NOT NULL DEFAULT 0, calls integer NOT NULL DEFAULT 0, PRIMARY KEY (day, feature));
`;

let runner: Runner | null = null, ready: Promise<void> | null = null;
/** Tests hand in a throwaway database here. */
export function setRunner(next: Runner | null) { runner = next; ready = null; }

function connect(): Runner {
  if (runner) return runner;
  if (!appDatabaseUrl()) throw new StoreUnavailable("No database");
  const pool = getAppPool()!;
  return async (text, params) => pool.query(text, params as any[]) as Promise<{ rows: Row[] }>;
}
async function prepare(run: Runner) {
  const made = await run("SELECT to_regclass('watch_schema') IS NOT NULL AS made");
  if (made.rows[0]?.made && Number((await run("SELECT max(version) AS v FROM watch_schema")).rows[0]?.v) >= VERSION) return;
  // One at a time across every server, and safe to repeat.
  await run(`BEGIN; SELECT pg_advisory_xact_lock(720431); ${TABLES} CREATE TABLE IF NOT EXISTS watch_schema (version integer PRIMARY KEY); INSERT INTO watch_schema VALUES (${VERSION}) ON CONFLICT DO NOTHING; COMMIT;`);
}
export async function query(text: string, params: unknown[] = []): Promise<Row[]> {
  const run = connect();
  ready ??= prepare(run).catch(error => { ready = null; throw error; });
  await ready;
  return (await run(text, params)).rows;
}
