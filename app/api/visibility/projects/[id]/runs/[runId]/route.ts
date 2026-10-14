import { eq, and } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityRuns } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { evidenceRun, deleteRun } from "@/lib/visibility-store";
export const runtime = "nodejs";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; runId: string }> }) {
  try {
    const { owner } = await tenant(), { id, runId } = await params;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const run = (await db.execute(evidenceRun(id, owner, runId))).rows[0];
    if (!run) throw new ApiError(404, "Not found");
    return Response.json(run);
  } catch (error) { return apiFailure(error); }
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; runId: string }> }) {
  try {
    const { owner } = await tenant(); await jsonBody(req); const { id, runId } = await params;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const rows = (await db.execute(deleteRun(id, owner, runId))).rows;
    if (!rows.length) throw new ApiError(404, "Not found"); return Response.json({ deleted: true });
  } catch (error) { return apiFailure(error); }
}
