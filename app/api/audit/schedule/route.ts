import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduledAudits } from "@/db/schema";

export const runtime = "nodejs";

/** POST /api/audit/schedule — register a domain for recurring audits */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body?.domain || typeof body.domain !== "string") {
    return NextResponse.json({ error: "domain required" }, { status: 400 });
  }

  const domain = body.domain.toLowerCase();
  const email = body.email || null;

  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "DB not configured" }, { status: 503 });
  }

  try {
    await db
      .insert(scheduledAudits)
      .values({ domain, email })
      .onConflictDoNothing();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[schedule] Insert failed:", err);
    return NextResponse.json({ error: "Failed to schedule" }, { status: 500 });
  }
}

/** GET /api/audit/schedule — list all active scheduled audits (for cron) */
export async function GET() {
  const db = getDb();
  if (!db) {
    return NextResponse.json([]);
  }

  try {
    const rows = await db
      .select()
      .from(scheduledAudits)
      .where(eq(scheduledAudits.active, 1));
    return NextResponse.json(rows);
  } catch (err) {
    console.error("[schedule] List failed:", err);
    return NextResponse.json([]);
  }
}
