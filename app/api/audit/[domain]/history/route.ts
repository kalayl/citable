import { NextRequest, NextResponse } from "next/server";
import { eq, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditSnapshots } from "@/db/schema";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
) {
  const { domain } = await params;
  const limit = Math.min(
    parseInt(req.nextUrl.searchParams.get("limit") || "20", 10),
    100
  );

  const db = getDb();
  if (!db) {
    return NextResponse.json([]);
  }

  try {
    const rows = await db
      .select({
        overallScore: auditSnapshots.overallScore,
        categoryScores: auditSnapshots.categoryScores,
        createdAt: auditSnapshots.createdAt,
      })
      .from(auditSnapshots)
      .where(eq(auditSnapshots.domain, domain.toLowerCase()))
      .orderBy(desc(auditSnapshots.createdAt))
      .limit(limit);

    return NextResponse.json(rows);
  } catch (err) {
    console.error("[history] Query failed:", err);
    return NextResponse.json([]);
  }
}
