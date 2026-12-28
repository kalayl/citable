import { z } from "zod";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { captureConsented } from "@/lib/analytics";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
export async function POST(req: Request) {
  try {
    const value = z.object({ consent: z.literal(true), sessionId: z.string().uuid(), event: z.enum(["audit_started", "audit_completed", "account_seen", "return_visit", "project_created", "visibility_run_requested", "feedback_saved", "share_created", "re_audit_requested"]),
      attribution: z.object({ source: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional(), campaign: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional() }).default({}) }).parse(await jsonBody(req));
    const db = getDb(); if (!db) throw new ApiError(503, "Durable event storage unavailable");
    if (!(await checkRateLimit(`event:${getClientIp(req)}`, false)).success) throw new ApiError(429, "Event limit reached");
    await db.execute(sql`INSERT INTO product_events(id, session_id, event, attribution)
      SELECT ${crypto.randomUUID()}, ${value.sessionId}, ${value.event}, ${JSON.stringify(value.attribution)}::jsonb
      WHERE (SELECT count(*) FROM product_events WHERE session_id = ${value.sessionId} AND created_at > now()-interval '1 day') < 100`);
    // The privacy page promises a year at most. Bounded, so one visit never pays for a long clean-up.
    await db.execute(sql`DELETE FROM product_events WHERE id IN (SELECT id FROM product_events WHERE created_at < now()-interval '1 year' ORDER BY created_at LIMIT 200)`);
    await captureConsented(value.event, value.attribution, true, value.sessionId);
    return Response.json({ recorded: true });
  } catch (error) { return apiFailure(error); }
}
