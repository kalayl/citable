import { sql } from "drizzle-orm";
export interface ClaimInput { id: string; projectId: string; owner: string; key: string; day: string; requests: number; micros: number; maxRequests: number; maxMicros: number; metadata: object }
/** Unique run claim precedes global daily reservation in a single SQL statement.
 * Duplicate keys cannot reserve twice, even across serverless workers. Reservations
 * are conservative and never refunded after failures, preventing retry-based spend.
 */
export function claimVisibility(i: ClaimInput) {
  return sql`WITH owned AS (
    SELECT id FROM visibility_projects WHERE id = ${i.projectId} AND owner = ${i.owner} FOR KEY SHARE
  ), claimed AS (
    INSERT INTO visibility_runs(id, project_id, owner, idempotency_key, status, result)
    SELECT ${i.id}, ${i.projectId}, ${i.owner}, ${i.key}, 'running', ${JSON.stringify(i.metadata)}::jsonb FROM owned
    ON CONFLICT(project_id, idempotency_key) DO NOTHING RETURNING id
  ), budget AS (
    INSERT INTO visibility_budgets(id, requests, reserved_micros)
    SELECT ${`global:${i.day}`}, ${i.requests}, ${i.micros} FROM claimed WHERE ${i.requests} <= ${i.maxRequests} AND ${i.micros} <= ${i.maxMicros}
    ON CONFLICT(id) DO UPDATE SET requests = visibility_budgets.requests + ${i.requests}, reserved_micros = visibility_budgets.reserved_micros + ${i.micros}
    WHERE visibility_budgets.requests + ${i.requests} <= ${i.maxRequests} AND visibility_budgets.reserved_micros + ${i.micros} <= ${i.maxMicros}
    RETURNING id
  ) SELECT claimed.id, EXISTS(SELECT 1 FROM budget) AS budget_ok FROM claimed`;
}
export function ownedRun(projectId: string, owner: string, key: string) {
  return sql`SELECT * FROM visibility_runs WHERE project_id = ${projectId} AND owner = ${owner} AND idempotency_key = ${key} LIMIT 1`;
}
export function claimCron(token: string) {
  return sql`WITH due AS (
    SELECT id FROM scheduled_audits WHERE active = 1 AND owner IS NOT NULL AND next_run_at <= now()
    AND (lease_until IS NULL OR lease_until < now()) ORDER BY next_run_at LIMIT 5 FOR UPDATE SKIP LOCKED
  ) UPDATE scheduled_audits s SET lease_token = ${token}, lease_until = now() + interval '15 minutes'
    FROM due WHERE s.id = due.id RETURNING s.id, s.domain, s.owner, s.frequency`;
}
export function evidenceRun(projectId: string, owner: string, runId: string) {
  return sql`SELECT * FROM visibility_runs WHERE id = ${runId} AND project_id = ${projectId} AND owner = ${owner} LIMIT 1`;
}
export function ownedFeedback(owner: string, projectId: string | null) {
  return projectId ? sql`SELECT * FROM learning_records WHERE owner = ${owner} AND project_id = ${projectId} ORDER BY created_at DESC LIMIT 100` :
    sql`SELECT * FROM learning_records WHERE owner = ${owner} ORDER BY created_at DESC LIMIT 100`;
}
export function deleteRun(projectId: string, owner: string, runId: string) {
  return sql`DELETE FROM visibility_runs WHERE id = ${runId} AND project_id = ${projectId} AND owner = ${owner} RETURNING id`;
}
