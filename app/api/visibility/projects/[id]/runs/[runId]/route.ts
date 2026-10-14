import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityRuns, visibilityProjects } from "@/db/schema";
import { tenant, apiFailure } from "@/lib/tenant";

export const runtime = "nodejs";

/** GET /api/visibility/projects/[id]/runs/[runId] — get a single run result */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { owner } = await tenant();
    const { id: projectId, runId } = await params;
    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    const runs = await db
      .select()
      .from(visibilityRuns)
      .where(eq(visibilityRuns.id, runId))
      .limit(1);
    if (!runs[0] || runs[0].owner !== owner || runs[0].projectId !== projectId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(runs[0]);
  } catch (e) {
    return apiFailure(e);
  }
}

/** DELETE /api/visibility/projects/[id]/runs/[runId] — delete a run */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { owner } = await tenant();
    const { id: projectId, runId } = await params;
    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    await db
      .delete(visibilityRuns)
      .where(eq(visibilityRuns.id, runId));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiFailure(e);
  }
}
