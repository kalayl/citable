import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits, auditSnapshots } from "@/db/schema";
import { runAudit } from "@/lib/audit";
import { cronAuthorized, cadence } from "@/lib/safety";
import { claimCron } from "@/lib/visibility-store";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(req: Request) {
  if (!cronAuthorized(process.env.CRON_SECRET, req.headers.get("authorization"))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb(); if (!db) return Response.json({ error: "Durable database required" }, { status: 503 });
  try {
    const leaseToken = crypto.randomUUID();
    // Single statement row locks + SKIP LOCKED avoid concurrent duplicate executions.
    // A 15-minute lease exceeds the complete 300-second invocation budget.
    const claimed = await db.execute(claimCron(leaseToken));
    const results: { id: string; status: string; score?: number }[] = [];
    for (const row of claimed.rows as { id: string; domain: string; owner: string; frequency: string }[]) {
      try {
        const result = await runAudit(`https://${row.domain}`, { fresh: true });
        if (!result.pagesCrawled) throw new Error("No pages crawled");
        await db.insert(auditSnapshots).values({ id: `${row.id}:${leaseToken}`, owner: row.owner, domain: row.domain, overallScore: result.overallScore,
          categoryScores: Object.fromEntries(result.categories.map((c) => [c.key, c.score])), result }).onConflictDoNothing();
        await db.update(scheduledAudits).set({ lastAuditAt: new Date(), nextRunAt: new Date(Date.now() + cadence(row.frequency)), leaseToken: null, leaseUntil: null, lastError: null })
          .where(and(eq(scheduledAudits.id, row.id), eq(scheduledAudits.leaseToken, leaseToken)));
        results.push({ id: row.id, status: "ok", score: result.overallScore });
      } catch {
        await db.update(scheduledAudits).set({ lastError: "Audit failed or target unavailable; inspect incident logs", nextRunAt: new Date(Date.now() + cadence(row.frequency)), leaseToken: null, leaseUntil: null })
          .where(and(eq(scheduledAudits.id, row.id), eq(scheduledAudits.leaseToken, leaseToken)));
        results.push({ id: row.id, status: "failed" });
      }
    }
    // Clean up crashed visibility runs, preserving any recorded partial evidence.
    await db.execute(sql`UPDATE visibility_runs SET status = 'failed' WHERE status = 'running' AND created_at < now() - interval '15 minutes'`);
    return Response.json({ processed: results.length, failed: results.filter((r) => r.status === "failed").length, results });
  } catch { return Response.json({ error: "Cron storage unavailable" }, { status: 503 }); }
}
