import { eq, and, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditSnapshots } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { boundedLimit, safeUrl } from "@/lib/safety";
import { runAudit } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
export const runtime = "nodejs";
export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
export async function GET(req: Request, { params }: Context) {
  try { const { owner } = await tenant(); const domain = safeUrl((await params).domain).hostname;
    const limit = boundedLimit(new URL(req.url).searchParams.get("limit")); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    return Response.json(await db.select({ overallScore: auditSnapshots.overallScore, categoryScores: auditSnapshots.categoryScores, createdAt: auditSnapshots.createdAt }).from(auditSnapshots)
      .where(and(eq(auditSnapshots.domain, domain), eq(auditSnapshots.owner, owner))).orderBy(desc(auditSnapshots.createdAt)).limit(limit));
  } catch (error) { return apiFailure(error); }
}
export async function POST(req: Request, { params }: Context) {
  try { const { owner } = await tenant(); await jsonBody(req); const domain = safeUrl((await params).domain).hostname;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    if (!(await checkRateLimit(getClientIp(req), false)).success) throw new ApiError(429, "Audit limit reached or distributed limiter unavailable");
    const result = await runAudit(`https://${domain}`, { fresh: true });
    await db.insert(auditSnapshots).values({ owner, domain, overallScore: result.overallScore, categoryScores: Object.fromEntries(result.categories.map((c) => [c.key, c.score])), result });
    return Response.json(result);
  } catch (error) { return apiFailure(error); }
}
export async function DELETE(req: Request, { params }: Context) {
  try { const { owner } = await tenant(); await jsonBody(req); const domain = safeUrl((await params).domain).hostname;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    await db.delete(auditSnapshots).where(and(eq(auditSnapshots.domain, domain), eq(auditSnapshots.owner, owner))); return Response.json({ deleted: true });
  } catch (error) { return apiFailure(error); }
}
