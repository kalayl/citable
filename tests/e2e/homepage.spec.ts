import { test, expect, type Page } from "@playwright/test";
import { blocked, clean, faults, serve } from "./fixtures";

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

for (const width of [1280, 768, 360]) {
  test(`check a site from the homepage to a copied fix at ${width}px`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width, height: 844 });
    await serve(page, blocked);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can AI search read your website?");
    await noOverflow(page);
    await expect(page.getByText("Two of five can't get in")).toBeVisible();
    await page.getByRole("button", { name: "Let ChatGPT in" }).click();
    await page.getByRole("button", { name: "Let Perplexity in" }).click();
    await expect(page.getByText("Every AI search can get in")).toBeVisible();
    await page.getByLabel("Website address").fill("https://news.example/some/page");
    await page.getByRole("button", { name: "Check my site" }).click();
    await expect(page).toHaveURL(/\/report\/news\.example$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ChatGPT search and Perplexity are blocked from this site");
    await expect(page.locator(".question .status-blocked")).toBeVisible();
    await expect(page.locator(".map-names li")).toHaveText(["ChatGPT is blocked", "Claude can get in", "Perplexity is blocked", "Google can get in", "Bing can get in"]);
    await expect(page.locator("main")).not.toContainText(/\/100|unverified|legacy/i);
    await page.getByRole("button", { name: "Copy the lines" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /");
    await page.getByRole("button", { name: "It's on purpose" }).click();
    await expect(page.getByText("One item hidden as deliberate.")).toBeVisible();
    await page.getByRole("button", { name: "Show again" }).click();
    for (const summary of await page.locator(".more > details > summary").all()) await summary.click();
    await noOverflow(page);
  });
}

test("several fixes are listed with their pages, and copied together", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await serve(page, faults);
  await page.goto("/report/shop.example");
  await expect(page.locator(".fix")).toHaveCount(2);
  await expect(page.locator(".fix .picture")).toHaveCount(2);
  await page.getByText("How to fix it").first().click();
  await expect(page.getByText("4 pages affected")).toBeVisible();
  await page.getByRole("button", { name: "Copy all fixes" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("https://shop.example/delivery");
});

test("a clean site says so without inventing work", async ({ page }) => {
  await serve(page, clean);
  await page.goto("/report/good.example");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("AI search can reach and read this site");
  await expect(page.locator(".fixes")).toHaveCount(0);
  await expect(page.locator(".question .status-unknown")).toBeVisible();
});

test("compare shows both sites' answers side by side", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/compare", route => route.fulfill({ json: { you: clean, them: blocked } }));
  await page.goto("/compare");
  await page.getByLabel("Your website").fill("good.example");
  await page.getByLabel("Another website").fill("news.example");
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByRole("table").locator(".status-blocked")).toBeVisible();
  await noOverflow(page);
});

test("a site that can't be found gets a useful message", async ({ page }) => {
  await page.route("**/api/audit", route => route.fulfill({ status: 502, json: { error: "x", code: "homepage_transport", failure: { kind: "transport", stage: "dns", upstreamStatus: null } } }));
  await page.goto("/");
  await page.getByLabel("Website address").fill("misspelt.example");
  await page.getByRole("button", { name: "Check my site" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "misspelt" })).toContainText("We couldn't find misspelt.example. Check the spelling");
});

test("menu has five links, and every page has one heading and its own title and address", async ({ page, request }) => {
  await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  await page.goto("/");
  await expect(page.locator(".desktop-nav a")).toHaveText(["Check a site", "Watch a site", "More tools", "How it works", "Use with AI"]);
  const titles = new Set<string>();
  const urls = [...(await (await request.get("/sitemap.xml")).text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  expect(urls.length).toBeGreaterThan(15);
  for (const url of urls) {
    const res = await page.goto(new URL(url).pathname);
    expect(res?.status(), url).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }), url).toHaveCount(1);
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(url);
    const title = await page.title(); expect(titles.has(title), title).toBe(false); titles.add(title);
  }
});

test("pages that don't exist are readable, and odd report addresses are refused", async ({ page }) => {
  for (const path of ["/nothing-here", "/report/not%20a%20site", "/report/localhost"]) {
    const res = await page.goto(path); expect(res?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "There's no page here" })).toBeVisible();
  }
});
