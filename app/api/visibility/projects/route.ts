import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { visibilityProjects } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { ProjectSchema } from "@/lib/visibility";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const { owner } = await tenant(); const config = ProjectSchema.parse(await jsonBody(req));
    if (config.prompts.length * config.repeats > 12) throw new ApiError(400, "Maximum 12 requests per panel");
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const id = crypto.randomUUID();
    // Transaction-scoped advisory lock serializes project quota checks per owner.
    const created = await db.execute(sql`WITH lock AS (SELECT pg_advisory_xact_lock(hashtextextended(${owner}, 0))),
      quota AS (SELECT count(*) AS n FROM visibility_projects, lock WHERE owner = ${owner})
      INSERT INTO visibility_projects(id, owner, config) SELECT ${id}, ${owner}, ${JSON.stringify(config)}::jsonb FROM quota WHERE n < 5 RETURNING id`);
    if (!created.rows.length) throw new ApiError(429, "Preview limit is five projects; delete a project before adding another");
    return Response.json({ id }, { status: 201 });
  } catch (error) { return apiFailure(error); }
}
export async function GET() {
  try { const { owner } = await tenant(); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    return Response.json(await db.select().from(visibilityProjects).where(and(eq(visibilityProjects.owner, owner), sql`NOT (${visibilityProjects.config} ? 'surfaces')`)).orderBy(desc(visibilityProjects.createdAt)).limit(5));
  } catch (error) { return apiFailure(error); }
}
