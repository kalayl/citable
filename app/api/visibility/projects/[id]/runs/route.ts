import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityProjects, visibilityRuns } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { getProviderConfig, ProjectSchema, queryProvider, computeShareOfVoice, recommendations, type VisibilityAnswer } from "@/lib/visibility";
import { z } from "zod";
import { claimVisibility } from "@/lib/visibility-store";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let startedId: string | undefined;
  try {
    const { owner } = await tenant(); const { id: projectId } = await params;
    const { idempotencyKey } = z.object({ idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/) }).parse(await jsonBody(req));
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const [project] = await db.select().from(visibilityProjects).where(and(eq(visibilityProjects.id, projectId), eq(visibilityProjects.owner, owner))).limit(1);
    if (!project) throw new ApiError(404, "Not found");
    const [prior] = await db.select().from(visibilityRuns).where(and(eq(visibilityRuns.projectId, projectId), eq(visibilityRuns.owner, owner), eq(visibilityRuns.idempotencyKey, idempotencyKey))).limit(1);
    if (prior) return Response.json(prior);
    const config = getProviderConfig();
    if (!config) return Response.json({ status: "unconfigured", error: "Visibility requires explicit provider activation, model, token and cost budgets. No requests were sent." }, { status: 503 });
    const panel = ProjectSchema.parse(project.config), total = panel.prompts.length * panel.repeats;
    if (total > 12) throw new ApiError(400, "Maximum 12 requests per run");
    const micros = total * config.requestMicros;
    const id = crypto.randomUUID(), day = new Date().toISOString().slice(0, 10);
    const claim = await db.execute(claimVisibility({ id, projectId, owner, key: idempotencyKey, day, requests: total, micros, maxRequests: config.dailyRequests, maxMicros: config.dailyMicros,
      metadata: { reservedRequests: total, reservedMicros: micros, mode: config.mode, model: config.model, deadlineAt: new Date(Date.now() + 240_000).toISOString() } }));
    if (!claim.rows.length) {
      const [same] = await db.select().from(visibilityRuns).where(and(eq(visibilityRuns.projectId, projectId), eq(visibilityRuns.owner, owner), eq(visibilityRuns.idempotencyKey, idempotencyKey))).limit(1);
      if (same) return Response.json(same);
      throw new ApiError(409, "Run claim unavailable; retry with the same idempotency key");
    }
    if (!claim.rows[0].budget_ok) {
      await db.update(visibilityRuns).set({ status: "budget_exhausted", result: { error: "Daily global request or cost reservation budget exhausted; no provider requests sent" } }).where(eq(visibilityRuns.id, id));
      return Response.json({ id, status: "budget_exhausted" }, { status: 429 });
    }
    startedId = id;
    const answers: VisibilityAnswer[] = [];
    for (let repeat = 1; repeat <= panel.repeats; repeat++) for (const prompt of panel.prompts) {
      answers.push(await queryProvider(panel, prompt, repeat, config));
      await db.update(visibilityRuns).set({ result: { answers, reservedRequests: total, reservedMicros: micros } }).where(eq(visibilityRuns.id, id));
    }
    const status = answers.every((a) => a.status === "ok") ? "ok" : answers.every((a) => a.status === "failed") ? "failed" : "partial";
    const result = { answers, shareOfVoice: computeShareOfVoice(answers, panel), recommendations: recommendations(answers, panel), prompts: panel.prompts, repeats: panel.repeats,
      provider: config.provider, model: config.model, mode: config.mode, completedAt: new Date().toISOString(), reservedRequests: total, reservedMicros: micros,
      limitation: "Provider API panel only, not consumer ChatGPT or AI Overviews; cost is conservative reservation, not reconciled provider billing." };
    await db.update(visibilityRuns).set({ status, result }).where(eq(visibilityRuns.id, id));
    return Response.json({ id, projectId, status, result });
  } catch (error) {
    if (startedId) { try { await getDb()?.update(visibilityRuns).set({ status: "failed" }).where(eq(visibilityRuns.id, startedId)); } catch { /* preserve partial evidence */ } }
    return apiFailure(error);
  }
}
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { owner } = await tenant(), { id } = await params;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const [project] = await db.select().from(visibilityProjects).where(and(eq(visibilityProjects.id, id), eq(visibilityProjects.owner, owner))).limit(1);
    if (!project) throw new ApiError(404, "Not found");
    return Response.json(await db.select().from(visibilityRuns).where(and(eq(visibilityRuns.projectId, id), eq(visibilityRuns.owner, owner))).orderBy(desc(visibilityRuns.createdAt)).limit(50));
  } catch (error) { return apiFailure(error); }
}
