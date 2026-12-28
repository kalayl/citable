import { expect, test } from "@playwright/test";
const at = (d: number) => new Date(Date.UTC(2026, 11, d, 10)).toISOString();
export const base = { domain: "shop.example", frequency: "daily", email: null, emailConfirmed: false, status: "good", headline: "AI search can reach and read this site", fixes: 0, lastRun: at(28), nextRun: at(29), problem: null, since: at(20), checks: [], events: [], get visits(): object { return quiet; }, get visitsAddress() { return visitsAddress; } };
const quiet = { lastHeard: null, days: [], visitors: [] }, visitsAddress = "https://llmscore.io/api/visits/in?key=abcdefghijklmnop.ABCDEFGHIJKLMNOPQRSTUVWXYZ012345";
export const busy = { lastHeard: at(28), days: Array.from({ length: 30 }, (_, i) => ({ day: `2026-12-${String(Math.min(28, i + 1)).padStart(2, "0")}`, real: (i * 7) % 23, refused: i > 24 ? (i * 7) % 23 >> 1 : 0 })),
  visitors: [{ token: "OAI-SearchBot", name: "ChatGPT search", label: "ChatGPT search", purpose: "search", real: 184, refused: 31, failed: 0, otherName: 12, unproven: 0, refusedPages: ["/pricing", "/a-rather-long-address/for-a-page-that-was-refused-to-a-crawler"], last: "2026-12-28" }, { token: "Claude-User", name: "Claude", label: "Claude, opening a page for a user", purpose: "user", real: 9, refused: 0, failed: 0, otherName: 0, unproven: 0, refusedPages: [], last: "2026-12-27" }] };
const token = "abcdefghijklmnop.ABCDEFGHIJKLMNOPQRSTUVWXYZ012345";

test("watching a site gives a private page, and the link never goes into an address the server sees", async ({ page }) => {
  let made = "", view: object = { ...base, status: null, headline: null, lastRun: null }; const urls: string[] = [];
  page.on("request", r => urls.push(r.url()));
  await page.route("**/api/watch", async route => {
    if (route.request().method() === "POST") { made = route.request().postData()!; return route.fulfill({ json: { token, domain: "shop.example", email: "sent" } }); }
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    await route.fulfill({ json: view }); view = { ...base, email: "me@shop.example" };
  });
  await page.goto("/watch?site=shop.example");
  await expect(page.getByLabel("Website address")).toHaveValue("shop.example");
  await page.getByLabel(/Email for alerts/).fill("me@shop.example"); await page.getByRole("button", { name: "Watch this site" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("shop.example"); await expect(page.getByText(/We've sent you an email/)).toBeVisible();
  await expect(page.getByText("AI search can reach and read this site")).toBeVisible({ timeout: 8000 });
  expect(JSON.parse(made)).toEqual({ site: "shop.example", frequency: "daily", email: "me@shop.example" });
  expect(urls.some(u => u.includes(token))).toBe(false);
  await page.getByText("Cloudflare", { exact: true }).click(); await expect(page.locator("pre.tall")).toContainText(visitsAddress);
  await page.goto("/watch"); await page.getByRole("button", { name: "shop.example" }).click(); await expect(page.getByText(/Waiting for you to confirm/)).toBeVisible();
});
test("changes are shown newest first with what broke, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/watch", route => route.fulfill({ json: { ...base, visits: busy, status: "blocked", headline: "ChatGPT search, Claude search and Perplexity are blocked from this site", fixes: 2, email: "me@shop.example", emailConfirmed: true,
    checks: [28, 27, 26].map(d => ({ at: at(d), status: d === 28 ? "blocked" : "good", headline: "x" })),
    events: [{ at: at(28), urgent: true, emailed: true, changes: [{ id: "blocked", kind: "worse", urgent: true, text: "robots.txt now turns away ChatGPT search", pages: [] }, { id: "pages-gone", kind: "worse", urgent: true, text: "One page has gone", pages: ["https://shop.example/a-rather-long-address/for-a-page-that-has-gone-missing"] }] }] } }));
  await page.goto(`/watch#${token}`);
  await expect(page.getByText("robots.txt now turns away ChatGPT search")).toBeVisible(); await expect(page.locator(".watch-strip li")).toHaveCount(3); await expect(page.locator(".visit-chart li")).toHaveCount(30); await expect(page.getByRole("row", { name: /ChatGPT search/ })).toContainText("31"); await expect(page.getByRole("link", { name: "See what to fix" })).toHaveAttribute("href", "/report/shop.example");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("email links confirm once and stop alerts only after a click", async ({ page }) => {
  await page.route("**/api/watch", route => route.fulfill({ json: { ...base, email: "me@shop.example", emailConfirmed: true } }));
  await page.route("**/api/watch/confirm", route => route.fulfill({ json: { token } }));
  await page.goto("/watch?confirm#one.two"); await expect(page.getByText(/Emails go to/)).toBeVisible(); await expect(page).toHaveURL(new RegExp(`/watch#${token}$`));
  let stopped = 0; await page.route("**/api/watch/stop?t=*", route => { stopped++; return route.fulfill({ json: { stopped: true } }); });
  await page.goto("/tools"); await page.goto(`/watch?stop#${token}`); await expect(page.getByRole("heading", { name: "Stop these alerts?" })).toBeVisible(); expect(stopped).toBe(0);
  await page.getByRole("button", { name: "Stop the emails" }).click(); await expect(page.getByRole("heading", { name: "Alerts stopped" })).toBeVisible();
});
test("a wrong link and an old address both lead somewhere useful", async ({ page }) => {
  await page.route("**/api/watch", route => route.fulfill({ status: 401, json: { error: "This private link isn't right. Open it again from your bookmark or email." } }));
  await page.goto("/watch#nope"); await expect(page.getByText(/private link isn't right/)).toBeVisible(); await page.getByRole("button", { name: "Watch a site" }).click(); await expect(page.getByLabel("Website address")).toBeVisible();
  await page.goto("/schedules"); await expect(page).toHaveURL(/\/watch$/);
});
