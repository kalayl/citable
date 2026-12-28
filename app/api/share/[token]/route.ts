import { LEGACY_NOTICE } from "@/lib/audit-measurement";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { sharedReports } from "@/db/schema";
import { tenant, jsonBody, apiFailure, ApiError } from "@/lib/tenant";
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!/^[a-f0-9]{64}$/.test(token)) throw new ApiError(404, "Not found");
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    const [share] = await db.select({ report: sharedReports.report }).from(sharedReports).where(and(eq(sharedReports.token, token), gt(sharedReports.expiresAt, new Date()))).limit(1);
    if (!share) throw new ApiError(404, "Share expired or revoked");
    return Response.json({...share.report as Record<string,unknown>,legacyScoreNotice:LEGACY_NOTICE}, { headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
  } catch (error) { return apiFailure(error); }
}
export async function DELETE(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try { const { owner } = await tenant(); await jsonBody(req); const { token } = await params;
    const db = getDb(); if (!db) throw new ApiError(503, "Durable database required");
    await db.delete(sharedReports).where(and(eq(sharedReports.token, token), eq(sharedReports.owner, owner)));
    return Response.json({ revoked: true });
  } catch (error) { return apiFailure(error); }
}
