import { test, expect } from "@playwright/test";

// Deterministic browser-only fixtures exercise rendering without spending a provider
// budget, sending an email, changing a repository or relying on crawl availability.
const checks = ["llms.txt", "llms-full.txt", "JSON-LD", "AI-crawler robots", "Extractability", "Sitemap", "Canonicals", "OG / Twitter cards", "Internal linking", "AI visibility", "Content gaps"];
const fixture = {
  domain: "fixture.example", url: "https://fixture.example", overallScore: 64,
  crawledAt: "2026-10-20T12:00:00Z", pagesCrawled: 3,
  categories: checks.map((name, i) => ({ name, key: `check-${i}`, score: i === 0 ? 0 : 70, issues: [{ severity: i === 0 ? "critical" : "pass", message: i === 0 ? "llms.txt not found" : "Check completed", fix: i === 0 ? "Add a reviewed page reference file." : "" }], topFixes: [] })),
  topFixes: [{ category: "llms.txt", severity: "critical", message: "llms.txt not found", fix: "Add a reviewed page reference file." }],
};

for (const width of [1440, 768, 390]) {
  test(`design and functional states at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
    await page.route("**/api/audit", route => route.fulfill({ json: fixture }));
    await page.route("**/api/audit/fixture.example", route => route.fulfill({ json: fixture }));
    await page.route("**/api/audit/fixture.example/history?limit=12", route => route.fulfill({ json: [{ overallScore: 64, createdAt: "2026-10-20T12:00:00Z" }, { overallScore: 0, createdAt: "2026-10-19T12:00:00Z" }] }));
    await page.route("**/api/github/repos", route => route.fulfill({ json: { connected: false, repos: [] } }));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("AI-searchreadiness");
    await expect(page.locator("#checks a")).toHaveCount(11);
    const title = await page.getByRole("heading", { level: 1 }).evaluate(el => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(title.height / title.line).toBeLessThanOrEqual(2.1);
    await page.getByLabel("Website URL", { exact: true }).focus();
    expect(await page.getByLabel("Website URL", { exact: true }).evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.getByLabel("Website URL", { exact: true }).fill("fixture.example");
    await page.getByRole("button", { name: "Audit website", exact: true }).click();
    await expect(page.getByRole("link", { name: /View full report/ })).toBeVisible();
    await page.getByRole("link", { name: /View full report/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("fixture.example");
    await expect(page.getByRole("heading", { name: "Score history", exact: true })).toBeVisible();
    await expect(page.locator(".report-category-row")).toHaveCount(11);
    await expect(page.locator(".score-history tbody tr").first()).toContainText("0");
    await expect(page.getByText("PR execution is disabled in this preview.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.goto("/compare");
    await page.route("**/api/compare", route => route.fulfill({ json: { you: fixture, them: { ...fixture, domain: "other.fixture.example", overallScore: 60 }, deltas: checks.map(category => ({ category, youScore: 70, themScore: 60, diff: 10 })) } }));
    await page.getByLabel("your site", { exact: true }).fill("fixture.example");
    await page.getByLabel("competitor", { exact: true }).fill("other.fixture.example");
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page.getByText("Your readiness score is 4 points higher.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.goto("/");
    await page.route("**/api/audit", route => route.fulfill({ status: 422, json: { error: "Website unavailable" } }));
    await page.getByLabel("Website URL", { exact: true }).fill("fixture.example");
    await page.getByRole("button", { name: "Audit website", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Website unavailable" })).toContainText("Website unavailable");
    if (width === 390) { await page.getByText("Menu", { exact: true }).click(); await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible(); }
    const decorativeGradients = await page.locator("body *").evaluateAll(els => els.filter(el => getComputedStyle(el).backgroundImage.includes("gradient")).length);
    expect(decorativeGradients).toBe(0);
  });
}

test("navigation routes and sign-in failure stay accessible", async ({ page }) => {
  await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  for (const route of ["/visibility", "/schedules", "/sharing", "/onboarding", "/signin", "/checks/llms-txt", "/checks/ai-visibility", "/checks/content-gaps", "/support", "/privacy", "/terms"]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "LLMScore home" })).toBeVisible();
  }
  await page.goto("/signin");
  await page.route("**/api/auth/pin", route => route.fulfill({ status: 503, json: { error: "Email sign-in unavailable" } }));
  await page.getByLabel("Email address", { exact: true }).fill("fixture@example.com");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.getByText("Email sign-in unavailable")).toBeVisible();
});
