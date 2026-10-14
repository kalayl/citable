import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { learningRecords } from "@/db/schema";
import { tenant, jsonBody, apiFailure } from "@/lib/tenant";
import { z } from "zod";

export const runtime = "nodejs";

const FeedbackSchema = z.object({
  runId: z.string().min(1),
  projectId: z.string().min(1),
  kind: z.enum(["helpful", "not_helpful", "content_suggestion"]),
  data: z.record(z.string(), z.unknown()).default({}),
});

/** POST /api/feedback — record human feedback as durable learning */
export async function POST(req: NextRequest) {
  try {
    const { owner } = await tenant();
    const body = await jsonBody(req);
    const parsed = FeedbackSchema.parse(body);
    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    const id = crypto.randomUUID();
    await db.insert(learningRecords).values({
      id,
      owner,
      projectId: parsed.projectId,
      runId: parsed.runId,
      kind: parsed.kind,
      data: parsed.data,
    });

    return NextResponse.json({ id });
  } catch (e) {
    return apiFailure(e);
  }
}

/** GET /api/feedback — list caller's learning records */
export async function GET(req: NextRequest) {
  try {
    const { owner } = await tenant();
    const db = getDb();
    if (!db) return NextResponse.json([]);
    const projectId = req.nextUrl.searchParams.get("projectId");
    const records = projectId
      ? await db.select().from(learningRecords).where(eq(learningRecords.projectId, projectId))
      : await db.select().from(learningRecords).where(eq(learningRecords.owner, owner));
    return NextResponse.json(records);
  } catch (e) {
    return apiFailure(e);
  }
}
