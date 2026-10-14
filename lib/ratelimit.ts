import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
let limiter: Ratelimit | null = null;
const local = new Map<string, { count: number; reset: number }>();
export interface RateLimitResult { success: boolean; limit?: number; remaining?: number; reset?: number }
export async function checkRateLimit(ip: string, _subscribed: boolean): Promise<RateLimitResult> {
  const configured = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && !/placeholder/i.test(process.env.UPSTASH_REDIS_REST_URL + process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!configured) {
    if (process.env.NODE_ENV === "production") return { success: false };
    const now = Date.now();
    for (const [key, value] of local) if (value.reset < now) local.delete(key);
    if (local.size > 1000) return { success: false };
    const entry = local.get(ip) || { count: 0, reset: now + 60_000 }; entry.count++; local.set(ip, entry);
    return { success: entry.count <= 5, limit: 5, remaining: Math.max(0, 5 - entry.count), reset: entry.reset };
  }
  try {
    limiter ||= new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(5, "1 m"), prefix: "llmscore:rl:preview" });
    return await limiter.limit(ip);
  } catch { return { success: false }; }
}
/** Requires a trusted ingress that overwrites these headers. Do not deploy behind an untrusted proxy. */
export function getClientIp(req: Request): string { return (req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown").slice(0, 100); }
