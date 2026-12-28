import { eq, and, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { safeUrl } from "@/lib/safety";
import { z } from "zod";
export const runtime = "nodejs";
const schema = z.object({ domain: z.string().max(253).transform((d) => safeUrl(d).hostname), frequency: z.enum(["daily", "weekly"]).default("weekly"), alertOptIn: z.literal(false).optional() });
export async function POST(req: Request) {
  try {
    const { owner } = await tenant(), body = schema.parse(await jsonBody(req));
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const id = crypto.randomUUID();
    const inserted = await db.execute(sql`WITH lock AS (SELECT pg_advisory_xact_lock(hashtextextended(${owner}, 0))),
      quota AS (SELECT count(*) n FROM scheduled_audits, lock WHERE owner = ${owner} AND active = 1)
      INSERT INTO scheduled_audits(id, domain, owner, frequency, next_run_at, alert_opt_in)
      SELECT ${id}, ${body.domain}, ${owner}, ${body.frequency}, now(), 0 FROM quota WHERE n < 3
      ON CONFLICT(owner, domain) DO UPDATE SET active = 1, frequency = ${body.frequency}, alert_opt_in = 0 RETURNING id`);
    if (!inserted.rows.length) throw new ApiError(429, "Three active schedules maximum in preview");
    return Response.json({ id: inserted.rows[0].id, emailAlerts: "not_available" });
  } catch (error) { return apiFailure(error); }
}
export async function GET() {
  try { const { owner } = await tenant(); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    return Response.json(await db.select({ id: scheduledAudits.id, domain: scheduledAudits.domain, frequency: scheduledAudits.frequency, nextRunAt: scheduledAudits.nextRunAt, lastAuditAt: scheduledAudits.lastAuditAt, lastError: scheduledAudits.lastError }).from(scheduledAudits).where(and(eq(scheduledAudits.owner, owner), eq(scheduledAudits.active, 1))).limit(3));
  } catch (error) { return apiFailure(error); }
}
export async function DELETE(req: Request) {
  try { const { owner } = await tenant(), body = schema.pick({ domain: true }).parse(await jsonBody(req)); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    await db.delete(scheduledAudits).where(and(eq(scheduledAudits.owner, owner), eq(scheduledAudits.domain, body.domain))); return Response.json({ deleted: true });
  } catch (error) { return apiFailure(error); }
}
