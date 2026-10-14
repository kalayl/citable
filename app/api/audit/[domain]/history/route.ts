import { NextRequest, NextResponse } from "next/server";
import { eq, and, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditSnapshots } from "@/db/schema";
import { tenant, apiFailure } from "@/lib/tenant";
import { boundedLimit } from "@/lib/safety";

export const runtime = "nodejs";

/** GET /api/audit/[domain]/history — list caller's audit snapshots for a domain. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
) {
  try {
    const { owner } = await tenant();
    const { domain } = await params;
    const limit = boundedLimit(req.nextUrl.searchParams.get("limit"), 20, 100);

    const db = getDb();
    if (!db) return NextResponse.json([]);

    const rows = await db
      .select({
        overallScore: auditSnapshots.overallScore,
        categoryScores: auditSnapshots.categoryScores,
        createdAt: auditSnapshots.createdAt,
      })
      .from(auditSnapshots)
      .where(
        and(
          eq(auditSnapshots.domain, domain.toLowerCase()),
          eq(auditSnapshots.owner, owner),
        )
      )
      .orderBy(desc(auditSnapshots.createdAt))
      .limit(limit);

    return NextResponse.json(rows);
  } catch (e) {
    return apiFailure(e);
  }
}

/** DELETE /api/audit/[domain]/history — delete caller's audit history for a domain. */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
) {
  try {
    const { owner } = await tenant();
    const { domain } = await params;

    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    await db
      .delete(auditSnapshots)
      .where(
        and(
          eq(auditSnapshots.domain, domain.toLowerCase()),
          eq(auditSnapshots.owner, owner),
        )
      );

    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiFailure(e);
  }
}
