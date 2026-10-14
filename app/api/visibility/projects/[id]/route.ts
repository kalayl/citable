import { eq, and } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityProjects } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { owner } = await tenant(); await jsonBody(req); const { id } = await params;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const rows = await db.delete(visibilityProjects).where(and(eq(visibilityProjects.id, id), eq(visibilityProjects.owner, owner))).returning({ id: visibilityProjects.id });
    if (!rows.length) throw new ApiError(404, "Not found");
    return Response.json({ deleted: true, cascades: ["runs", "feedback", "experiments"] });
  } catch (error) { return apiFailure(error); }
}
