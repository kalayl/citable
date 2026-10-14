import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql, type SQL } from "drizzle-orm";
import { claimVisibility, claimCron, ownedRun, type ClaimInput } from "../lib/visibility-store";
const connection = process.env.TEST_POSTGRES_URL;
const run = promisify(execFile);
function render(query: SQL): string {
  const q = new PgDialect().sqlToQuery(query);
  return q.sql.replace(/\$(\d+)/g, (_, n) => { const v = q.params[Number(n) - 1]; return typeof v === "number" ? String(v) : v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`; });
}
async function pg(query: SQL | string) {
  const { stdout } = await run("psql", [connection!, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", typeof query === "string" ? query : render(query)]);
  return stdout.trim();
}
const make = (id: string, key: string, day = "2026-10-14", owner = "tenant-a", projectId = "project-a"): ClaimInput => ({ id, key, day, owner, projectId, requests: 2, micros: 100, maxRequests: 6, maxMicros: 300, metadata: {} });
test("real PostgreSQL: route claim SQL ownership, idempotency, concurrent daily caps and rollover", { skip: !connection }, async () => {
  await pg("TRUNCATE visibility_projects, visibility_budgets RESTART IDENTITY CASCADE; INSERT INTO visibility_projects(id,owner,config) VALUES ('project-a','tenant-a','{}'),('project-b','tenant-b','{}');");
  assert.equal(await pg(claimVisibility(make("bad", "key-bad", "2026-10-14", "tenant-b"))), "", "wrong owner cannot claim a project");
  const duplicate = await Promise.all(Array.from({ length: 8 }, (_, n) => pg(claimVisibility(make(`duplicate-${n}`, "same-key")))));
  assert.equal(duplicate.filter(Boolean).length, 1, "one atomic claim under concurrent same-key calls");
  assert.equal(await pg("SELECT requests FROM visibility_budgets WHERE id='global:2026-10-14'"), "2", "duplicate run reserves only once");
  const parallel = await Promise.all(Array.from({ length: 8 }, (_, n) => pg(claimVisibility(make(`parallel-${n}`, `key-${n}`)))));
  assert.equal(parallel.filter((s) => s.endsWith("|t")).length, 2, "only two additional runs fit caps");
  assert.equal(await pg("SELECT requests||'|'||reserved_micros FROM visibility_budgets WHERE id='global:2026-10-14'"), "6|300");
  assert.equal(await pg(ownedRun("project-a", "tenant-b", "same-key")), "", "idempotency result never leaks to another tenant");
  assert.equal(await pg(ownedRun("project-b", "tenant-b", "same-key")), "", "same key cannot leak across projects");
  assert.match(await pg(claimVisibility(make("tomorrow", "key-tomorrow", "2026-10-15"))), /\|t$/, "new UTC day gets independent finite budget");
  const costOnly = make("cost", "cost-key", "2026-10-16"); costOnly.maxMicros = 50;
  assert.match(await pg(claimVisibility(costOnly)), /\|f$/, "cost cap refuses even when request cap has room");
});
test("real PostgreSQL: cron uses due cadence, tenant ownership and exclusive row leases", { skip: !connection }, async () => {
  await pg("TRUNCATE scheduled_audits; INSERT INTO scheduled_audits(id,domain,owner,next_run_at) VALUES ('due','example.com','tenant-a',now()-interval '1 hour'),('future','future.com','tenant-a',now()+interval '1 day'),('legacy','legacy.com',NULL,now()-interval '1 day');");
  const claims = await Promise.all(Array.from({ length: 6 }, (_, n) => pg(claimCron(`lease-${n}`))));
  assert.equal(claims.filter(Boolean).length, 1, "one worker claims due schedule");
  assert.match(claims.find(Boolean)!, /^due\|example.com\|tenant-a\|weekly$/);
  assert.equal(await pg("SELECT count(*) FROM scheduled_audits WHERE lease_token IS NOT NULL"), "1");
  await pg("UPDATE scheduled_audits SET lease_until=now()-interval '1 minute' WHERE id='due'");
  assert.match(await pg(claimCron("recovery")), /^due\|/, "expired lease recoverable");
});
test("real PostgreSQL: explicit shares revoke without deleting audits; cascaded project deletion", { skip: !connection }, async () => {
  await pg("INSERT INTO shared_reports(token,owner,domain,report,expires_at) VALUES ('share-a','tenant-a','sub.example.com','{}',now()+interval '1 day'); INSERT INTO audit_snapshots(id,domain,owner,overall_score,category_scores,result) VALUES ('snapshot','sub.example.com','tenant-a',80,'{}','{}') ON CONFLICT DO NOTHING;");
  const attempted = await pg(sql`DELETE FROM shared_reports WHERE token = ${"share-a"} AND owner = ${"tenant-b"} RETURNING token`);
  assert.equal(attempted, "", "other owner cannot revoke");
  assert.equal(await pg(sql`DELETE FROM shared_reports WHERE token = ${"share-a"} AND owner = ${"tenant-a"} RETURNING token`), "share-a");
  assert.equal(await pg("SELECT count(*) FROM audit_snapshots WHERE id='snapshot'"), "1", "revocation never destroys audit history");
  await pg("DELETE FROM visibility_projects WHERE id='project-a' AND owner='tenant-a'");
  assert.equal(await pg("SELECT count(*) FROM visibility_runs WHERE project_id='project-a'"), "0", "project delete cascades runs");
});
test("real PostgreSQL: feedback route SQL and run deletion enforce both owner and project", { skip: !connection }, async () => {
  const { evidenceRun, ownedFeedback, deleteRun } = await import("../lib/visibility-store");
  await pg("INSERT INTO visibility_projects(id,owner,config) VALUES ('feedback-a','tenant-a','{}'),('feedback-b','tenant-b','{}') ON CONFLICT DO NOTHING; INSERT INTO visibility_runs(id,project_id,owner,idempotency_key,status,result) VALUES ('feedback-run-a','feedback-a','tenant-a','fa','ok','{}'),('feedback-run-b','feedback-b','tenant-b','fb','ok','{}') ON CONFLICT DO NOTHING; INSERT INTO learning_records(id,owner,project_id,run_id,kind,data) VALUES ('learning-b','tenant-b','feedback-b','feedback-run-b','helpful','{}') ON CONFLICT DO NOTHING;");
  assert.equal(await pg(evidenceRun("feedback-b", "tenant-a", "feedback-run-b")), "", "cannot submit feedback against other tenant evidence");
  assert.equal(await pg(evidenceRun("feedback-a", "tenant-b", "feedback-run-a")), "");
  assert.equal(await pg(ownedFeedback("tenant-a", "feedback-b")), "", "project filter does not remove owner scope");
  assert.equal(await pg(deleteRun("feedback-b", "tenant-a", "feedback-run-b")), "", "cannot delete another owner's run");
  assert.equal(await pg(deleteRun("feedback-b", "tenant-b", "feedback-run-b")), "feedback-run-b");
  assert.equal(await pg("SELECT count(*) FROM learning_records WHERE id='learning-b'"), "0", "deletion cascades feedback");
});
