import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { isIP } from "node:net";
import { appSql as sql, appDatabaseUrl } from "../db/transport";
const limiters = new Map<number, Ratelimit>();
const local = new Map<string, { count: number; reset: number }>();
export interface RateLimitResult { success: boolean; limit?: number; remaining?: number; reset?: number; reason?: "quota" | "unavailable" }

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

async function checkPgRateLimit(ip: string, now: number, max: number): Promise<RateLimitResult> {
  try {
    // Explicit ::bigint cast: @vercel/postgres sends JS numbers as float8, but PG function calls require implicit cast to bigint which doesn't exist for float8->int8.
    await sql`SELECT cleanup_rate_limits(${now}::bigint)`;
    const result = await sql`
      INSERT INTO rate_limits (ip, count, window_start)
      VALUES (${ip}, 1, ${now}::bigint)
      ON CONFLICT (ip) DO UPDATE
      SET count = CASE
        WHEN rate_limits.window_start <= ${now}::bigint - ${WINDOW_MS} THEN 1
        ELSE rate_limits.count + 1
      END,
      window_start = CASE
        WHEN rate_limits.window_start <= ${now}::bigint - ${WINDOW_MS} THEN ${now}::bigint
        ELSE rate_limits.window_start
      END
      RETURNING count, window_start`;
    const row = result.rows[0] as { count: number; window_start: number } | undefined;
    if (!row) return { success: false, reason: "unavailable" };
    const count = Number(row.count);
    const windowStart = Number(row.window_start);
    if (count > max) {
      return { success: false, reason: "quota", limit: max, remaining: 0, reset: windowStart + WINDOW_MS };
    }
    return { success: true, limit: max, remaining: Math.max(0, max - count), reset: windowStart + WINDOW_MS };
  } catch {
    if (process.env.NODE_ENV === "production") return { success: false, reason: "unavailable" };
    return { success: false, reason: "unavailable" };
  }
}
/** `bucket` keeps separate counts for separate doors, so assistants never use up a visitor's checks. */
export async function checkRateLimit(client: string, _subscribed: boolean, { bucket, max = MAX_PER_WINDOW }: { bucket?: string; max?: number } = {}): Promise<RateLimitResult> {
  if (process.env.NODE_ENV === "production" && client === "unknown") return { success: false, reason: "unavailable" };
  const ip = bucket ? `${bucket}:${client}` : client;
  const now = Date.now();
  const upstashConfigured = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && !/placeholder/i.test(process.env.UPSTASH_REDIS_REST_URL + process.env.UPSTASH_REDIS_REST_TOKEN);
  const pgConfigured = Boolean(appDatabaseUrl());
  if (upstashConfigured) {
    try {
      let limiter = limiters.get(max);
      if (!limiter) limiters.set(max, limiter = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(max, "1 m"), prefix: "llmscore:rl:preview" }));
      const result = await limiter.limit(ip);
      if (result.reason === "timeout") return { success: false, reason: "unavailable" };
      return { ...result, reason: result.success ? undefined : "quota" };
    } catch { return { success: false, reason: "unavailable" }; }
  }
  if (pgConfigured) {
    return checkPgRateLimit(ip, now, max);
  }
  if (process.env.NODE_ENV === "production") return { success: false, reason: "unavailable" };
  // Local development fallback (in-memory Map)
  for (const [key, value] of local) if (value.reset <= now) local.delete(key);
  if (!local.has(ip) && local.size >= 1000) return { success: false, reason: "unavailable" };
  const entry = local.get(ip) || { count: 0, reset: now + WINDOW_MS }; entry.count++; local.set(ip, entry);
  return { success: entry.count <= max, reason: entry.count <= max ? undefined : "quota", limit: max, remaining: Math.max(0, max - entry.count), reset: entry.reset };
}
/** Vercel overwrites its dedicated header. Other hosts require an ingress that overwrites forwarding headers. */
export function getClientIp(req: Request): string {
  const raw = process.env.VERCEL === "1"
    ? req.headers.get("x-vercel-forwarded-for")
    : req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip");
  const ip = raw?.split(",")[0].trim() || "";
  return isIP(ip) ? ip.toLowerCase() : "unknown";
}
