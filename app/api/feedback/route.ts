import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { learningRecords, visibilityRuns } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { FeedbackSchema } from "@/lib/learning";
import { evidenceRun, ownedFeedback } from "@/lib/visibility-store";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const { owner } = await tenant(), feedback = FeedbackSchema.parse(await jsonBody(req));
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    for (const runId of [feedback.runId, feedback.data.baselineRunId, feedback.data.postRunId].filter(Boolean) as string[]) {
      const run = (await db.execute(evidenceRun(feedback.projectId, owner, runId))).rows[0];
      if (!run) throw new ApiError(404, "Run not found");
      if (run.status === "running") throw new ApiError(409, "Completed evidence required");
      if (feedback.data.recommendationId && runId === feedback.runId && !(run.result as any)?.recommendations?.some((r: any) => r.id === feedback.data.recommendationId)) throw new ApiError(400, "Recommendation not found");
    }
    const id = crypto.randomUUID();
    const rows = await db.execute(sql`INSERT INTO learning_records(id, owner, project_id, run_id, kind, data)
      SELECT ${id}, ${owner}, ${feedback.projectId}, ${feedback.runId}, ${feedback.kind}, ${JSON.stringify({ ...feedback.data, consent: true, state: "human_review", automaticMutation: false })}::jsonb
      WHERE (SELECT count(*) FROM learning_records WHERE owner = ${owner} AND project_id = ${feedback.projectId}) < 200 RETURNING id`);
    if (!rows.rows.length) throw new ApiError(429, "Learning-record preview cap reached");
    return Response.json({ id, automaticMutation: false }, { status: 201 });
  } catch (error) { return apiFailure(error); }
}
export async function GET(req: Request) {
  try {
    const { owner } = await tenant(); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const projectId = new URL(req.url).searchParams.get("projectId");
    return Response.json((await db.execute(ownedFeedback(owner, projectId))).rows);
  } catch (error) { return apiFailure(error); }
}
