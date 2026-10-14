import { NextRequest, NextResponse } from "next/server";
import { eq, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityProjects, visibilityRuns } from "@/db/schema";
import { tenant, apiFailure } from "@/lib/tenant";
import { getProviderConfig, runVisibilityPanel, computeShareOfVoice, type VisibilityPrompt } from "@/lib/visibility";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 120;

const RunSchema = z.object({ idempotencyKey: z.string().min(1).max(128) });

/** POST /api/visibility/projects/[id]/runs — start a visibility run (idempotent) */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { owner } = await tenant();
    const { id: projectId } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = RunSchema.parse(body);

    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    // Verify ownership
    const projects = await db
      .select()
      .from(visibilityProjects)
      .where(eq(visibilityProjects.id, projectId))
      .limit(1);
    if (!projects[0] || projects[0].owner !== owner) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Idempotency: return existing run if same key
    const existing = await db
      .select()
      .from(visibilityRuns)
      .where(eq(visibilityRuns.idempotencyKey, parsed.idempotencyKey))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json({ runId: existing[0].id, status: existing[0].status, result: existing[0].result });
    }

    const config = getProviderConfig();
    if (!config) {
      const runId = crypto.randomUUID();
      await db.insert(visibilityRuns).values({
        id: runId, projectId, owner, idempotencyKey: parsed.idempotencyKey,
        status: "unconfigured", result: { error: "No visibility provider configured" },
      });
      return NextResponse.json({ runId, status: "unconfigured" });
    }

    const projectConfig = projects[0].config as any;
    const prompts: VisibilityPrompt[] = projectConfig.prompts;
    const repeats = projectConfig.repeats || 1;
    const domain = projectConfig.domain;
    const competitors = projectConfig.competitors || [];

    // Reserve budget for all prompts * repeats
    const totalRequests = prompts.length * repeats;
    const { reserveBudget } = await import("@/lib/visibility");
    const budgetOk = await reserveBudget(totalRequests);
    if (!budgetOk) {
      const runId = crypto.randomUUID();
      await db.insert(visibilityRuns).values({
        id: runId, projectId, owner, idempotencyKey: parsed.idempotencyKey,
        status: "budget_exhausted", result: { error: "Daily request budget exhausted" },
      });
      return NextResponse.json({ runId, status: "budget_exhausted" });
    }

    const runId = crypto.randomUUID();
    await db.insert(visibilityRuns).values({
      id: runId, projectId, owner, idempotencyKey: parsed.idempotencyKey,
      status: "running", result: null,
    });

    // Run asynchronously (best-effort; in production this would be a queue job)
    const allAnswers = [];
    for (let r = 0; r < repeats; r++) {
      const answers = await runVisibilityPanel(prompts, domain, competitors, config);
      allAnswers.push(...answers);
    }

    const shareOfVoice = computeShareOfVoice(allAnswers, domain, competitors);
    const result = {
      answers: allAnswers,
      shareOfVoice,
      provider: config.provider,
      model: config.model,
      mode: config.mode,
      timestamp: new Date().toISOString(),
    };

    const overallStatus = allAnswers.every((a) => a.status === "ok")
      ? "ok"
      : allAnswers.every((a) => a.status === "failed")
        ? "failed"
        : "partial";

    await db
      .update(visibilityRuns)
      .set({ status: overallStatus, result })
      .where(eq(visibilityRuns.id, runId));

    return NextResponse.json({ runId, status: overallStatus, result });
  } catch (e) {
    return apiFailure(e);
  }
}

/** GET /api/visibility/projects/[id]/runs — list runs for a project */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { owner } = await tenant();
    const { id: projectId } = await params;
    const db = getDb();
    if (!db) return NextResponse.json([]);

    const projects = await db
      .select()
      .from(visibilityProjects)
      .where(eq(visibilityProjects.id, projectId))
      .limit(1);
    if (!projects[0] || projects[0].owner !== owner) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const runs = await db
      .select()
      .from(visibilityRuns)
      .where(eq(visibilityRuns.projectId, projectId))
      .orderBy(desc(visibilityRuns.createdAt))
      .limit(50);

    return NextResponse.json(runs);
  } catch (e) {
    return apiFailure(e);
  }
}
