import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

/** GET /api/health — launch readiness check */
export async function GET() {
  const checks: Record<string, "ok" | "missing"> = {
    database: process.env.POSTGRES_URL || process.env.DATABASE_URL ? "ok" : "missing",
    authSecret: process.env.AUTH_SECRET ? "ok" : "missing",
    cronSecret: process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 24 && !/placeholder/i.test(process.env.CRON_SECRET) ? "ok" : "missing",
    resend: process.env.RESEND_API_KEY && !/placeholder/i.test(process.env.RESEND_API_KEY) ? "ok" : "missing",
    github: process.env.GITHUB_CLIENT_ID ? "ok" : "missing",
    google: process.env.GOOGLE_CLIENT_ID ? "ok" : "missing",
    stripe: process.env.STRIPE_SECRET_KEY && !/placeholder/i.test(process.env.STRIPE_SECRET_KEY) ? "ok" : "missing",
    openai: process.env.OPENAI_API_KEY && !/placeholder/i.test(process.env.OPENAI_API_KEY) ? "ok" : "missing",
    upstash: process.env.UPSTASH_REDIS_REST_URL && !/placeholder/i.test(process.env.UPSTASH_REDIS_REST_URL) ? "ok" : "missing",
    posthog: process.env.NEXT_PUBLIC_POSTHOG_KEY ? "ok" : "missing",
    sentry: process.env.SENTRY_DSN ? "ok" : "missing",
  };
  const allOk = Object.values(checks).every((v) => v === "ok");
  return NextResponse.json({ status: allOk ? "ready" : "partial", checks });
}
