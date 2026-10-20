import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { isIP } from "node:net";
let limiter: Ratelimit | null = null;
const local = new Map<string, { count: number; reset: number }>();
export interface RateLimitResult { success: boolean; limit?: number; remaining?: number; reset?: number; reason?: "quota" | "unavailable" }
export async function checkRateLimit(ip: string, _subscribed: boolean): Promise<RateLimitResult> {
  if (process.env.NODE_ENV === "production" && ip === "unknown") return { success: false, reason: "unavailable" };
  const configured = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && !/placeholder/i.test(process.env.UPSTASH_REDIS_REST_URL + process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!configured) {
    if (process.env.NODE_ENV === "production") return { success: false, reason: "unavailable" };
    const now = Date.now();
    for (const [key, value] of local) if (value.reset <= now) local.delete(key);
    if (!local.has(ip) && local.size >= 1000) return { success: false, reason: "unavailable" };
    const entry = local.get(ip) || { count: 0, reset: now + 60_000 }; entry.count++; local.set(ip, entry);
    return { success: entry.count <= 5, reason: entry.count <= 5 ? undefined : "quota", limit: 5, remaining: Math.max(0, 5 - entry.count), reset: entry.reset };
  }
  try {
    limiter ||= new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(5, "1 m"), prefix: "llmscore:rl:preview" });
    const result = await limiter.limit(ip);
    if (result.reason === "timeout") return { success: false, reason: "unavailable" };
    return { ...result, reason: result.success ? undefined : "quota" };
  } catch { return { success: false, reason: "unavailable" }; }
}
/** Vercel overwrites its dedicated header. Other hosts require an ingress that overwrites forwarding headers. */
export function getClientIp(req: Request): string {
  const raw = process.env.VERCEL === "1"
    ? req.headers.get("x-vercel-forwarded-for")
    : req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip");
  const ip = raw?.split(",")[0].trim() || "";
  return isIP(ip) ? ip.toLowerCase() : "unknown";
}
