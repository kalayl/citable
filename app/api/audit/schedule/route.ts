import { NextRequest, NextResponse } from "next/server";
import { eq, and } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits } from "@/db/schema";
import { tenant, jsonBody, apiFailure } from "@/lib/tenant";
import { cadence } from "@/lib/safety";
import { z } from "zod";

export const runtime = "nodejs";

const ScheduleSchema = z.object({
  domain: z.string().min(3).max(253),
  frequency: z.enum(["daily", "weekly"]).default("weekly"),
  alertOptIn: z.boolean().default(false),
});

/** POST /api/audit/schedule — register a domain for recurring audits (authenticated, tenant-scoped). */
export async function POST(req: NextRequest) {
  try {
    const { owner } = await tenant();
    const body = await jsonBody(req);
    const parsed = ScheduleSchema.parse(body);
    const domain = parsed.domain.toLowerCase().trim();

    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    await db
      .insert(scheduledAudits)
      .values({
        domain,
        owner,
        frequency: parsed.frequency,
        alertOptIn: parsed.alertOptIn ? 1 : 0,
        nextRunAt: new Date(),
      })
      .onConflictDoUpdate({
        target: scheduledAudits.id,
        set: { frequency: parsed.frequency, alertOptIn: parsed.alertOptIn ? 1 : 0, active: 1, nextRunAt: new Date() },
      });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiFailure(e);
  }
}

/** GET /api/audit/schedule — list caller's active scheduled audits only. */
export async function GET() {
  try {
    const { owner } = await tenant();
    const db = getDb();
    if (!db) return NextResponse.json([]);
    const rows = await db
      .select()
      .from(scheduledAudits)
      .where(and(eq(scheduledAudits.owner, owner), eq(scheduledAudits.active, 1)));
    return NextResponse.json(rows);
  } catch (e) {
    return apiFailure(e);
  }
}

/** DELETE /api/audit/schedule — deactivate a scheduled audit (authenticated, tenant-scoped). */
export async function DELETE(req: NextRequest) {
  try {
    const { owner } = await tenant();
    const body = await jsonBody(req);
    const domain = typeof (body as any)?.domain === "string" ? (body as any).domain.toLowerCase() : "";
    if (!domain) return NextResponse.json({ error: "domain required" }, { status: 400 });

    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    await db
      .update(scheduledAudits)
      .set({ active: 0 })
      .where(and(eq(scheduledAudits.owner, owner), eq(scheduledAudits.domain, domain)));

    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiFailure(e);
  }
}
