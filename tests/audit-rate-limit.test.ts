import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "../lib/ratelimit";
import { POST } from "../app/api/audit/route";

// Actual handler and limiter, isolated environment and clock, no crawl/provider/DB.
test("missing production limiter is infrastructure failure, never exhausted quota", async () => {
  const env = { ...process.env };
  try {
    Object.assign(process.env, { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "", STRIPE_SECRET_KEY: "" });
    const limit = await checkRateLimit("198.51.100.123", false);
    assert.equal(limit.success, false);
    const res = await POST(new NextRequest("https://llmscore.io/api/audit", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.123" }, body: JSON.stringify({ url: "https://llmscore.io" }) }));
    assert.equal(res.status, 503, "missing Upstash must not tell first-time user they exhausted quota");
    const body = await res.json();
    assert.equal(body.code, "audit_temporarily_unavailable");
    assert.equal(res.headers.get("Retry-After"), "60");
    assert.doesNotMatch(body.error, /too many|URL|publicly accessible/i);
  } finally { process.env = env; }
});

test("actual local limiter retains five-per-minute cap, isolates IPs and resets at exact boundary", async () => {
  const env = { ...process.env }; const clock = Date.now;
  let now = 10_000;
  try {
    Object.assign(process.env, { NODE_ENV: "test", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "", STRIPE_SECRET_KEY: "" });
    Date.now = () => now;
    for (let i = 0; i < 5; i++) assert.equal((await checkRateLimit("boundary-fixture", false)).success, true);
    const denied = await checkRateLimit("boundary-fixture", false);
    assert.equal(denied.success, false); assert.equal(denied.reset, 70_000);
    assert.equal((await checkRateLimit("other-fixture", false)).success, true);
    now = 70_000;
    assert.equal((await checkRateLimit("boundary-fixture", false)).success, true);
  } finally { Date.now = clock; process.env = env; }
});

test("Vercel ingress identity ignores forged forwarding chain and validates IPs", () => {
  const env = { ...process.env };
  try {
    process.env.VERCEL = "1";
    assert.equal(getClientIp(new Request("https://llmscore.io", { headers: { "x-vercel-forwarded-for": "198.51.100.42", "x-forwarded-for": "198.51.100.99, 198.51.100.42" } })), "198.51.100.42");
    assert.equal(getClientIp(new Request("https://llmscore.io", { headers: { "x-forwarded-for": "forged" } })), "unknown");
  } finally { process.env = env; }
});

test("actual route rejects sixth request with seconds and reset timestamp, no crawl", async () => {
  const env = { ...process.env }; const clock = Date.now;
  try {
    Object.assign(process.env, { NODE_ENV: "test", VERCEL: "", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "", STRIPE_SECRET_KEY: "" }); Date.now = () => 100_000;
    for (let i = 0; i < 5; i++) await checkRateLimit("198.51.100.77", false);
    const res = await POST(new NextRequest("https://llmscore.io/api/audit", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.77" }, body: JSON.stringify({ url: "https://llmscore.io" }) }));
    assert.equal(res.status, 429); assert.equal(res.headers.get("Retry-After"), "60");
    const body = await res.json(); assert.equal(body.retryAfterSeconds, 60); assert.equal(body.retryAt, 160_000);
  } finally { Date.now = clock; process.env = env; }
});
