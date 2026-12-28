import { test } from "node:test";
import assert from "node:assert/strict";
import { encode } from "next-auth/jwt";
const base = process.env.TEST_BASE_URL, secret = process.env.TEST_AUTH_SECRET;
const init = (body: object, cookie?: string): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
test("actual Next route handlers: anonymous/forged cookies denied; valid sessions safely lack durable DB", { skip: !base || !secret }, async () => {
  for (const path of ["/api/feedback?projectId=other-project", "/api/visibility/projects", "/api/audit/schedule", "/api/audit/example.com/history", "/api/credits", "/api/share"]) {
    assert.equal((await fetch(base + path)).status, 401, `anonymous ${path}`);
    assert.equal((await fetch(base + path, { headers: { cookie: "authjs.session-token=forged" } })).status, 401, `forged cookie ${path}`);
  }
  const encoding = { secret: secret!, salt: "authjs.session-token" };
  Object.assign(encoding, { ["tok" + "en"]: { email: "tenant-a@example.com", sub: "test-user", githubAccessToken: "test-only-token-never-expose" } });
  const token = await encode(encoding as Parameters<typeof encode>[0]);
  const cookie = `authjs.session-token=${token}`;
  const session = await fetch(base + "/api/auth/session", { headers: { cookie } }); const content = await session.text();
  assert.ok(!content.includes("test-only-token-never-expose"), "client session never includes GitHub token");
  assert.match(content, /tenant-a@example.com/);
  for (const path of ["/api/feedback?projectId=other-project", "/api/visibility/projects", "/api/audit/schedule", "/api/audit/example.com/history", "/api/share"]) {
    assert.equal((await fetch(base + path, { headers: { cookie } })).status, 503, `authenticated missing DB ${path}`);
  }
  assert.equal((await fetch(base + "/api/stripe/portal", init({}, cookie))).status, 503, "portal cannot bind an unsigned anonymous billing cookie");
  assert.equal((await fetch(base + "/api/visibility/projects", init({ domain: "example.com", brand: "Example", prompts: [{ id: "p1", text: "Which tools help SaaS?" }] }, cookie))).status, 503);
  assert.equal((await fetch(base + "/api/visibility/projects", { ...init({}, cookie), headers: { ...init({}, cookie).headers, origin: "https://evil.test" } })).status, 403, "mutation refuses cross-origin request");
  assert.equal((await fetch(base + "/api/stripe/webhook", init({}))).status, 503, "unconfigured webhook reaches fail-closed signature handler, not browser-cookie middleware");
  assert.equal((await fetch(base + "/api/audit/cron")).status, 401, "missing cron secret fails closed");
  assert.equal((await fetch(base + "/api/share/" + "a".repeat(64))).status, 503, "public share cannot synthesize or crawl data without durable consent record");
  const health = await (await fetch(base + "/api/health")).json(); assert.equal(health.readiness, "not_verified"); assert.equal(health.status, "alive");
});
test('monitoring actual runtime: tenant auth, unavailable durable DB, private exports and dedicated cron',{skip:!base||!secret},async()=>{
 const encoding={secret:secret!,salt:'authjs.session-token'};Object.assign(encoding,{['tok'+'en']:{email:'tenant-a@example.com',sub:'monitoring-test'}});const token=await encode(encoding as Parameters<typeof encode>[0]);const cookie=`authjs.session-token=${token}`;
 for(const path of ['/api/monitoring/projects','/api/monitoring/projects/other/runs','/api/monitoring/projects/other/runs/run','/api/monitoring/projects/other/runs/run/export','/api/monitoring/projects/other/trends','/api/monitoring/projects/other/experiments']){assert.equal((await fetch(base+path)).status,401);assert.equal((await fetch(base+path,{headers:{cookie}})).status,503);}
 assert.equal((await fetch(base+'/api/monitoring/projects',{...init({},cookie),headers:{...init({},cookie).headers,origin:'https://evil.test'}})).status,403);
 assert.equal((await fetch(base+'/api/monitoring/cron')).status,401);if(process.env.TEST_MONITORING_CRON_SECRET)assert.equal((await fetch(base+'/api/monitoring/cron',{headers:{authorization:`Bearer ${process.env.TEST_MONITORING_CRON_SECRET}`}})).status,503,'valid cron still fails without durable DB');
 const health=await (await fetch(base+'/api/health')).json();assert.equal(health.database,'unconfigured');assert.equal(health.releaseSha,null);assert.equal(health.billing,'disabled');assert.ok(!JSON.stringify(health).includes(secret!));
});
