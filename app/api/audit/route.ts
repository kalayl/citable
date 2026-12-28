import { NextRequest, NextResponse } from "next/server";
import { runAudit, normalizeUrl } from "@/lib/audit";
import { isStripeConfigured, PRICING_SUMMARY } from "@/lib/stripe";
import { getRecord, canAccessFullReport } from "@/lib/credits";
import { getOrCreateSessionId, attachSessionCookie } from "@/lib/session-anon";
import { trackAuditStarted, trackAuditCompleted } from "@/lib/analytics";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import type { AuditResult } from "@/lib/types";
import {z} from "zod";
import {validateFrozenPanel} from "@/lib/audit-panel";
import {jsonBody,apiFailure,ApiError} from "@/lib/tenant";
import {auditFailureResponse} from '@/lib/audit-failure';
import { toReport } from '@/lib/verdict';

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Audits are ALWAYS free — no signup, no limit (beyond rate limiting).
 * Free tier gets the score + top 3 fixes; all other issues are returned
 * with `locked: true` and redacted fix instructions. The full report
 * requires the $9 one-time unlock or a Pro+ subscription.
 */

function gateResult(result: AuditResult): AuditResult & { locked: boolean } {
  const top = result.topFixes.slice(0, 3);
  const isTop = (message: string) => top.some((t) => t.message === message);

  const categories = result.categories.map((c) => ({
    ...c,
    issues: c.issues.map((issue) => {
      if (issue.severity === "pass" || isTop(issue.message)) return issue;
      return { ...issue, fix: "", locked: true };
    }),
  }));

  return { ...result, categories, topFixes: top, locked: true };
}

export async function POST(req: NextRequest) {
  let body: { url: string; fresh?:boolean; panelUrls?:string[]; view?:'report' };
  try {
    body = z.object({url:z.string().max(2048),fresh:z.boolean().optional(),panelUrls:z.array(z.string().max(2048)).min(1).max(10).optional(),view:z.literal('report').optional()}).strict().parse(await jsonBody(req));
  } catch(e) {
    if(e instanceof ApiError)return apiFailure(e);
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.url || typeof body.url !== "string") {
    return NextResponse.json({ error: "Missing 'url' in body" }, { status: 400 });
  }
  const norm = normalizeUrl(body.url);
  if (!norm) {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  try{if(body.panelUrls)validateFrozenPanel(norm.baseUrl,body.panelUrls);}catch{return NextResponse.json({error:"Invalid audit panel"},{status:400});}

  const { sessionId, isNew } = getOrCreateSessionId(req);
  const billingEnabled = isStripeConfigured();

  // Per-IP admission fails closed if the distributed limiter is unavailable.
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
          ? "Audits are temporarily unavailable. Please try again later."
          : "Too many audits. Please wait before trying again.",
        code: unavailable ? "audit_temporarily_unavailable" : "rate_limited",
        retryAfter: unavailable ? undefined : rl.reset,
        retryAt: unavailable ? undefined : rl.reset,
        retryAfterSeconds,
      },
      { status: unavailable ? 503 : 429 },
    );
    res.headers.set("Retry-After", String(retryAfterSeconds));
    res.headers.set("Cache-Control", "no-store");
    if (isNew) attachSessionCookie(res, sessionId);
    return res;
  }

  await trackAuditStarted(norm.domain, "api", sessionId);

  try {
    const result = await runAudit(body.url,{fresh:body.fresh,panelUrls:body.panelUrls});
    await trackAuditCompleted(norm.domain, result.overallScore, sessionId);

    // Early access (Stripe not configured): everything is free, no gating.
    if (body.view === 'report') {
      const res = NextResponse.json(toReport(result));
      if (isNew) attachSessionCookie(res, sessionId);
      return res;
    }
    let payload: AuditResult & { locked?: boolean; pricing?: unknown } = result;
    if (billingEnabled) {
      const fullAccess = await canAccessFullReport(sessionId, norm.domain);
      if (!fullAccess) {
        payload = { ...gateResult(result), pricing: PRICING_SUMMARY };
      }
    }

    const res = NextResponse.json(payload);
    if (isNew) attachSessionCookie(res, sessionId);
    return res;
  } catch (e) {
    const failure=auditFailureResponse(e);
    const res=NextResponse.json(failure.body,{status:failure.status});
    res.headers.set('Cache-Control','no-store');
    if(isNew)attachSessionCookie(res,sessionId);
    return res;
  }
}
