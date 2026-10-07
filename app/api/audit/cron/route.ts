import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits, auditSnapshots } from "@/db/schema";
import { runAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const maxDuration = 300;

/** GET /api/audit/cron — run all active scheduled audits. Bearer CRON_SECRET required. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization") || "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "DB not configured" }, { status: 503 });
  }

  let schedules: { id: string; domain: string }[] = [];
  try {
    schedules = await db
      .select({ id: scheduledAudits.id, domain: scheduledAudits.domain })
      .from(scheduledAudits)
      .where(eq(scheduledAudits.active, 1));
  } catch (err) {
    console.error("[cron] Failed to list schedules:", err);
    return NextResponse.json({ error: "Failed to list schedules" }, { status: 500 });
  }

  const results: { domain: string; score: number; delta: number | null }[] = [];

  for (const s of schedules) {
    try {
      // Previous score for delta (most recent snapshot before this run)
      const prevRows = await import("drizzle-orm").then(({ desc }) =>
        db
          .select({ overallScore: auditSnapshots.overallScore })
          .from(auditSnapshots)
          .where(eq(auditSnapshots.domain, s.domain))
          .orderBy(desc(auditSnapshots.createdAt))
          .limit(1)
      );
      const prevScore = prevRows[0]?.overallScore ?? null;

      const result = await runAudit(`https://${s.domain}`);

      // runAudit may return a cached result without writing a new snapshot;
      // ensure a snapshot exists for this cron run.
      if (!prevScore || prevScore !== result.overallScore) {
        await db.insert(auditSnapshots).values({
          domain: s.domain,
          overallScore: result.overallScore,
          categoryScores: Object.fromEntries(
            result.categories.map((c) => [c.key, c.score])
          ),
          result,
        });
      }

      await db
        .update(scheduledAudits)
        .set({ lastAuditAt: new Date() })
        .where(eq(scheduledAudits.id, s.id));

      results.push({
        domain: s.domain,
        score: result.overallScore,
        delta: prevScore === null ? null : result.overallScore - prevScore,
      });
    } catch (err) {
      console.error(`[cron] Audit failed for ${s.domain}:`, err);
    }
  }

  return NextResponse.json({ audited: results.length, results });
}
