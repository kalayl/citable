import { NextRequest, NextResponse } from "next/server";
import { eq, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityProjects, visibilityRuns } from "@/db/schema";
import { tenant, jsonBody, apiFailure } from "@/lib/tenant";
import { z } from "zod";

export const runtime = "nodejs";

const ProjectSchema = z.object({
  domain: z.string().min(3).max(253),
  competitors: z.array(z.string().max(253)).max(10).default([]),
  prompts: z.array(z.object({ id: z.string(), text: z.string().min(1).max(2000) })).min(1).max(50),
  repeats: z.number().int().min(1).max(5).default(1),
});

/** POST /api/visibility/projects — create a visibility project */
export async function POST(req: NextRequest) {
  try {
    const { owner } = await tenant();
    const body = await jsonBody(req);
    const parsed = ProjectSchema.parse(body);
    const db = getDb();
    if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

    const id = crypto.randomUUID();
    await db.insert(visibilityProjects).values({
      id,
      owner,
      config: { domain: parsed.domain, competitors: parsed.competitors, prompts: parsed.prompts, repeats: parsed.repeats },
    });
    return NextResponse.json({ id });
  } catch (e) {
    return apiFailure(e);
  }
}

/** GET /api/visibility/projects — list caller's projects */
export async function GET() {
  try {
    const { owner } = await tenant();
    const db = getDb();
    if (!db) return NextResponse.json([]);
    const rows = await db
      .select()
      .from(visibilityProjects)
      .where(eq(visibilityProjects.owner, owner));
    return NextResponse.json(rows);
  } catch (e) {
    return apiFailure(e);
  }
}
