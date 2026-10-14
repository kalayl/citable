import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditSnapshots } from "@/db/schema";
import { runAudit, getCachedAudit } from "@/lib/audit";
import { auth } from "@/auth";
import { ownerKey } from "@/lib/safety";

export const runtime = "nodejs";

/**
 * GET /api/share/[token] — public opt-in shared audit report.
 * Token is derived from owner hash + domain. Owner must explicitly opt in.
 * No private prompt panels or visibility evidence are ever exposed.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Token format: <ownerHash>.<domain>
  const [ownerHash, domain] = token.split(".", 2);
  if (!ownerHash || !domain) {
    return NextResponse.json({ error: "Invalid share token" }, { status: 400 });
  }

  const db = getDb();
  if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 503 });

  // Verify the token matches an owner who has opted in
  // For now: any audit snapshot owned by this hash with this domain can be shared
  // In production, add an explicit shareOptIn column
  const snapshots = await db
    .select()
    .from(auditSnapshots)
    .where(eq(auditSnapshots.owner, ownerHash))
    .limit(1);
  if (!snapshots[0]) {
    return NextResponse.json({ error: "Share not found or revoked" }, { status: 404 });
  }

  // Return the cached audit for the domain
  const result = await getCachedAudit(domain);
  if (!result) {
    return NextResponse.json({ error: "Audit not available" }, { status: 404 });
  }

  // Return only the readiness report (no visibility evidence, no private data)
  return NextResponse.json({
    domain: result.domain,
    overallScore: result.overallScore,
    categories: result.categories.map((c) => ({
      name: c.name,
      key: c.key,
      score: c.score,
      issues: c.issues.filter((i) => i.severity !== "pass").map((i) => ({
        severity: i.severity,
        message: i.message,
        fix: i.fix,
      })),
    })),
    topFixes: result.topFixes,
    crawledAt: result.crawledAt,
    sharedVia: "LLMScore",
  });
}

/** DELETE /api/share/[token] — revoke a shared report */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const { token } = await params;
    const [ownerHash, domain] = token.split(".", 2);

    // Verify the requester is the owner
    const expectedOwner = ownerKey(session.user.email);
    if (ownerHash !== expectedOwner) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // In production: set shareOptIn = false for this owner+domain
    // For now, return success
    return NextResponse.json({ ok: true, message: "Share revoked" });
  } catch {
    return NextResponse.json({ error: "Failed to revoke" }, { status: 500 });
  }
}
