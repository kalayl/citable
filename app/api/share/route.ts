import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { sharedReports } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { safeUrl } from "@/lib/safety";
import { getCachedAudit } from "@/lib/audit";
import { LEGACY_NOTICE } from "@/lib/audit-measurement";
import { randomBytes } from "node:crypto";
export async function POST(req: Request) {
  try {
    const { owner } = await tenant();
    const { domain } = z.object({ domain: z.string().transform((d) => safeUrl(d).hostname), consent: z.literal(true) }).parse(await jsonBody(req));
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const cached = await getCachedAudit(domain); if (!cached) throw new ApiError(404, "Run a readiness audit first");
    const token = randomBytes(32).toString("hex");
    // Public projection excludes raw crawled content, PII, provider panels and recommendations.
    const report = { domain, overallScore: cached.overallScore, categories: cached.categories.map((c) => ({ name: c.key === "ai-visibility" ? "Brand and entity metadata" : c.name, key: c.key, score: c.score, outcomeCounts: c.measurement ? Object.fromEntries(["Confirmed issue","Advisory","Unknown","Not applicable","Observed pass"].map(outcome => [outcome,c.measurement!.observations.filter(o=>o.outcome===outcome).length])) : null })), crawledAt: cached.crawledAt, legacyScore: cached.legacyScore, coverage: cached.measurement?.coverage, applicability: cached.measurement?.applicability, methodology: LEGACY_NOTICE };
    const created = await db.execute(sql`INSERT INTO shared_reports(token, owner, domain, report, expires_at)
      SELECT ${token}, ${owner}, ${domain}, ${JSON.stringify(report)}::jsonb, now() + interval '30 days'
      WHERE (SELECT count(*) FROM shared_reports WHERE owner = ${owner} AND expires_at > now()) < 20 RETURNING token`);
    if (!created.rows.length) throw new ApiError(429, "Twenty active shares maximum");
    return Response.json({ token, url: `/shared/${token}`, expiresInDays: 30 }, { status: 201 });
  } catch (error) { return apiFailure(error); }
}
export async function GET() {
  try { const { owner } = await tenant(); const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    return Response.json(await db.select({ token: sharedReports.token, domain: sharedReports.domain, expiresAt: sharedReports.expiresAt }).from(sharedReports).where(eq(sharedReports.owner, owner)).limit(20));
  } catch (error) { return apiFailure(error); }
}
