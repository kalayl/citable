import { Resend } from "resend";
import { issuePin } from "@/lib/pin";
import { getDb } from "@/db";
import { jsonBody, apiFailure, ApiError } from "@/lib/tenant";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { z } from "zod";
import { authEmailApproved } from "@/lib/auth-email-policy";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const { email } = z.object({ email: z.email().max(254).transform((s) => s.trim().toLowerCase()) }).parse(await jsonBody(req));
    const key = process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY;
    if (!authEmailApproved() || !key || !getDb()) throw new ApiError(503, "Email authentication requires durable storage and an approved sender");
    const limit = await checkRateLimit(getClientIp(req), false); if (!limit.success) throw new ApiError(429, "Please wait before requesting another code");
    const pin = await issuePin(email); if (!pin) throw new ApiError(429, "Please wait before requesting another code");
    const { error } = await new Resend(key).emails.send({ from: process.env.EMAIL_FROM!, to: email, subject: "Your LLMScore sign-in code", text: `Your code is ${pin}. It expires in ten minutes. If you did not request it, ignore this email.` });
    if (error) throw new ApiError(503, "Email delivery unavailable");
    return Response.json({ ok: true });
  } catch (error) { return apiFailure(error); }
}
