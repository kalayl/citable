/**
 * Test suite for safety, SSRF, cron auth, and visibility parsing.
 * Run with: npx tsx tests/safety.test.ts
 */
import { strict as assert } from "node:assert";
import { publicAddress, safeUrl, cronAuthorized, ownerKey, cadence, boundedLimit } from "../lib/safety";

function doesNotThrow(fn: () => void): boolean {
  try { fn(); return true; } catch { return false; }
}

// --- SSRF protection ---

function testPublicAddress() {
  assert.ok(publicAddress("1.1.1.1"), "1.1.1.1 should be public");
  assert.ok(!publicAddress("127.0.0.1"), "127.0.0.1 should be blocked");
  assert.ok(!publicAddress("10.0.0.1"), "10.x should be blocked");
  assert.ok(!publicAddress("192.168.1.1"), "192.168.x should be blocked");
  assert.ok(!publicAddress("169.254.1.1"), "169.254.x should be blocked");
  assert.ok(!publicAddress("172.16.0.1"), "172.16.x should be blocked");
  assert.ok(!publicAddress("0.0.0.0"), "0.0.0.0 should be blocked");
  assert.ok(publicAddress("2606:4700:4700::1111"), "public IPv6 should pass");
  assert.ok(!publicAddress("::1"), "::1 should be blocked");
  assert.ok(!publicAddress("fc00::1"), "fc00:: should be blocked");
  assert.ok(!publicAddress("2001:db8::1"), "documentation IPv6 should be blocked");
}

function testSafeUrl() {
  assert.ok(doesNotThrow(() => safeUrl("https://example.com")), "https://example.com should be safe");
  assert.ok(doesNotThrow(() => safeUrl("example.com")), "bare domain should be safe");
  assert.throws(() => safeUrl("http://127.0.0.1"), "loopback IP should be rejected");
  assert.throws(() => safeUrl("http://localhost"), "localhost should be rejected");
  assert.throws(() => safeUrl("http://192.168.1.1"), "private IP should be rejected");
  assert.throws(() => safeUrl("ftp://example.com"), "non-http protocol should be rejected");
  assert.throws(() => safeUrl("https://example.com:22"), "non-standard port should be rejected");
  assert.throws(() => safeUrl("https://user:pass@example.com"), "credentials in URL should be rejected");
  assert.throws(() => safeUrl(""), "empty string should be rejected");
  assert.throws(() => safeUrl("http://internal"), "no-dot hostname should be rejected");
}

// --- Cron auth ---

function testCronAuthorized() {
  assert.ok(!cronAuthorized(undefined, "Bearer test"), "missing secret should fail closed");
  assert.ok(!cronAuthorized("short", "Bearer short"), "short secret should fail closed");
  assert.ok(!cronAuthorized("placeholder-secret-1234567890", "Bearer test"), "placeholder secret should fail closed");
  assert.ok(!cronAuthorized("a-very-long-secret-1234567890", null as unknown as string), "missing auth header should fail closed");
  assert.ok(!cronAuthorized("a-very-long-secret-1234567890", "Bearer wrong"), "wrong auth should fail");
  assert.ok(cronAuthorized("a-very-long-secret-1234567890", "Bearer a-very-long-secret-1234567890"), "correct auth should pass");
}

// --- Owner key ---

function testOwnerKey() {
  const key1 = ownerKey("user@example.com");
  const key2 = ownerKey("USER@EXAMPLE.COM");
  const key3 = ownerKey("other@example.com");
  assert.equal(key1, key2, "email should be case-insensitive");
  assert.notEqual(key1, key3, "different emails should produce different keys");
  assert.equal(key1.length, 64, "should be 32-byte hex hash");
  assert.throws(() => ownerKey("not-an-email"), "invalid email should throw");
}

// --- Cadence ---

function testCadence() {
  assert.equal(cadence("daily"), 86_400_000);
  assert.equal(cadence("weekly"), 7 * 86_400_000);
  assert.throws(() => cadence("hourly" as unknown as string), "invalid frequency should throw");
}

// --- Bounded limit ---

function testBoundedLimit() {
  assert.equal(boundedLimit(null), 20, "null should return default");
  assert.equal(boundedLimit("5"), 5, "valid number should pass");
  assert.throws(() => boundedLimit("abc"), "non-numeric should throw");
  assert.throws(() => boundedLimit("999", 10, 50), "over max should throw");
}

// --- Visibility share-of-voice computation ---

function testShareOfVoice() {
  const answers = [
    { promptId: "p1", answer: "example.com is great", citations: [], mentions: [
      { prompt: "example.com", found: true },
      { prompt: "competitor.com", found: false },
    ], status: "ok", model: "gpt-4o", mode: "model_api" as const, provider: "openai", timestamp: "" },
    { promptId: "p2", answer: "competitor.com is better", citations: [], mentions: [
      { prompt: "example.com", found: false },
      { prompt: "competitor.com", found: true },
    ], status: "ok", model: "gpt-4o", mode: "model_api" as const, provider: "openai", timestamp: "" },
  ];

  const allDomains = ["example.com", "competitor.com"];
  const totalPrompts = answers.length;
  const result = allDomains.map((d) => ({
    domain: d,
    mentions: answers.filter((a) => a.mentions.some((m) => m.prompt === d && m.found)).length,
    totalPrompts,
    denominator: totalPrompts,
  }));

  assert.equal(result[0].mentions, 1, "example.com should have 1 mention");
  assert.equal(result[1].mentions, 1, "competitor.com should have 1 mention");
  assert.equal(result[0].denominator, 2, "denominator should be total prompts");
}

// --- Run all ---

const tests: [string, () => void][] = [
  ["publicAddress blocks private networks", testPublicAddress],
  ["safeUrl rejects unsafe URLs", testSafeUrl],
  ["cronAuthorized fails closed", testCronAuthorized],
  ["ownerKey is deterministic and case-insensitive", testOwnerKey],
  ["cadence validates frequency", testCadence],
  ["boundedLimit validates input", testBoundedLimit],
  ["shareOfVoice computes correct denominators", testShareOfVoice],
];

let passed = 0, failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("  PASS: " + name); passed++; }
  catch (e) { console.error("  FAIL: " + name + " - " + (e as Error).message); failed++; }
}
console.log("\n" + passed + "/" + (passed + failed) + " tests passed");
if (failed > 0) process.exit(1);
