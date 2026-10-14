import { NextRequest, NextResponse } from "next/server";
import { eq, and, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits, auditSnapshots } from "@/db/schema";
import { runAudit } from "@/lib/audit";
import { cronAuthorized, cadence } from "@/lib/safety";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 300;

/** GET /api/audit/cron — run all active scheduled audits. Fail-closed CRON_SECRET required. */
export async function GET(req: NextRequest) {
  if (!cronAuthorized(process.env.CRON_SECRET, req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "DB not configured" }, { status: 503 });
  }

  // Lease: claim schedules whose nextRunAt is due and lease is free/expired.
  const leaseToken = randomUUID();
  const leaseUntil = new Date(Date.now() + 120_000); // 2 min lease
  const now = new Date();

  let schedules: { id: string; domain: string; frequency: string }[] = [];
  try {
    const due = await db
      .select({ id: scheduledAudits.id, domain: scheduledAudits.domain, frequency: scheduledAudits.frequency })
      .from(scheduledAudits)
      .where(
        and(
          eq(scheduledAudits.active, 1),
          lte(scheduledAudits.nextRunAt, now),
        )
      )
      .limit(20);

    for (const s of due) {
      await db
        .update(scheduledAudits)
        .set({ leaseUntil, leaseToken })
        .where(eq(scheduledAudits.id, s.id));
    }
    schedules = due;
  } catch (err) {
    console.error("[cron] Failed to list schedules:", err);
    return NextResponse.json({ error: "Failed to list schedules" }, { status: 500 });
  }

  const results: { domain: string; score: number; delta: number | null; error?: string }[] = [];

  for (const s of schedules) {
    try {
      const prevRows = await db
        .select({ overallScore: auditSnapshots.overallScore })
        .from(auditSnapshots)
        .where(eq(auditSnapshots.domain, s.domain))
        .orderBy(auditSnapshots.createdAt)
        .limit(1);
      const prevScore = prevRows[0]?.overallScore ?? null;

      const result = await runAudit(`https://${s.domain}`, { fresh: true });

      await db.insert(auditSnapshots).values({
        domain: s.domain,
        overallScore: result.overallScore,
        categoryScores: Object.fromEntries(
          result.categories.map((c) => [c.key, c.score])
        ),
        result,
      });

      const nextRun = new Date(Date.now() + cadence(s.frequency));
      await db
        .update(scheduledAudits)
        .set({ lastAuditAt: new Date(), nextRunAt: nextRun, leaseUntil: null, leaseToken: null, lastError: null })
        .where(eq(scheduledAudits.id, s.id));

      results.push({
        domain: s.domain,
        score: result.overallScore,
        delta: prevScore === null ? null : result.overallScore - prevScore,
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      console.error(`[cron] Audit failed for ${s.domain}:`, errorMsg);
      await db
        .update(scheduledAudits)
        .set({ lastError: errorMsg.slice(0, 500), nextRunAt: new Date(Date.now() + cadence(s.frequency)), leaseUntil: null, leaseToken: null })
        .where(eq(scheduledAudits.id, s.id));
      results.push({ domain: s.domain, score: 0, delta: null, error: errorMsg });
    }
  }

  return NextResponse.json({ audited: results.length, results });
}
