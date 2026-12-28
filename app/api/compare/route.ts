import { NextRequest, NextResponse } from "next/server";
import { runAudit, normalizeUrl, getCachedAudit } from "@/lib/audit";
import { getOrCreateSessionId, attachSessionCookie } from "@/lib/session-anon";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { isStripeConfigured } from "@/lib/stripe";
import { getRecord } from "@/lib/credits";
import type { AuditResult } from "@/lib/types";
import { auditFailureResponse } from "@/lib/audit-failure";
import { toReport } from "@/lib/verdict";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Run an audit for a domain, preferring the 1h cache when fresh. */
async function auditFor(url: string, domain: string): Promise<AuditResult> {
  const cached = await getCachedAudit(domain);
  if (cached?.verdict) return cached;
  return runAudit(url);
}

export async function POST(req: NextRequest) {
  let body: { you?: string; them?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { you, them } = body;
  if (!you || typeof you !== "string" || !them || typeof them !== "string") {
    return NextResponse.json(
      { error: "Missing 'you' or 'them' in body" },
      { status: 400 },
    );
  }

  const youNorm = normalizeUrl(you);
  const themNorm = normalizeUrl(them);
  if (!youNorm || !themNorm) {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }
  if (youNorm.domain === themNorm.domain) {
    return NextResponse.json(
      { error: "Both URLs are the same domain — enter two different sites to compare." },
      { status: 400 },
    );
  }

  const { sessionId, isNew } = getOrCreateSessionId(req);

  // Rate limiting (per IP; no-ops when Upstash is not configured).
  const billingEnabled = isStripeConfigured();
  const subscribed = billingEnabled
    ? (await getRecord(sessionId)).subscription?.status === "active"
    : false;
  const rl = await checkRateLimit(getClientIp(req), subscribed);
  if (!rl.success) {
    const unavailable = rl.reason === "unavailable" || !rl.reset;
    const retryAfterSeconds = unavailable ? 60 : Math.max(1, Math.ceil((rl.reset! - Date.now()) / 1000));
    const res = NextResponse.json(
      {
        error: unavailable
          ? "Comparisons are temporarily unavailable. Please try again later."
          : "Too many requests. Please wait before trying again.",
        code: unavailable ? "service_unavailable" : "rate_limited",
        retryAfterSeconds,
      },
      { status: unavailable ? 503 : 429 },
    );
    res.headers.set("Retry-After", String(retryAfterSeconds));
    res.headers.set("Cache-Control", "no-store");
    if (isNew) attachSessionCookie(res, sessionId);
    return res;
  }

  let failedDomain: string | undefined;
  const namingSite = <T,>(domain: string, work: Promise<T>) => work.catch(e => { failedDomain ??= domain; throw e; });
  try {
    const [youResult, themResult] = await Promise.all([
      namingSite(youNorm.domain, auditFor(you, youNorm.domain)),
      namingSite(themNorm.domain, auditFor(them, themNorm.domain)),
    ]);

    const res = NextResponse.json({ you: toReport(youResult), them: toReport(themResult) });
    if (isNew) attachSessionCookie(res, sessionId);
    return res;
  } catch (e) {
    const failure = auditFailureResponse(e);
    const res = NextResponse.json({ ...failure.body, domain: failedDomain }, { status: failure.status });
    res.headers.set("Cache-Control", "no-store");
    if (isNew) attachSessionCookie(res, sessionId);
    return res;
  }
}
