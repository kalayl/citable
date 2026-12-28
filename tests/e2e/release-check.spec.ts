import { expect, test } from "@playwright/test";
test("a new version is compared, and the file for GitHub uses the live address", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/release-check", route => route.fulfill({ json: { status: "stop", headline: "Stop: this release would block AI search", notes: ["This also blocks OpenAI training. That doesn't affect AI search."], compared: ["https://shop.example/"], live: "https://shop.example", preview: "https://new.example",
    problems: [{ id: "robots-blocks", title: "robots.txt would shut out every AI search crawler", detail: "Test servers often block all crawlers.", pages: [] }, { id: "pages-gone", title: "One page would disappear", detail: "Bring it back.", pages: ["https://shop.example/a-rather-long-address/for-a-page-that-would-go-missing-soon"] }] } }));
  await page.goto("/release-check"); await expect(page.getByRole("button", { name: "Compare them" })).toBeDisabled();
  await page.getByLabel("Live website").fill("https://shop.example/x"); await page.getByLabel("New version").fill("new.example"); await page.getByRole("button", { name: "Compare them" }).click();
  await expect(page.getByRole("heading", { name: "Stop: this release would block AI search" })).toBeVisible(); await expect(page.getByText("One page would disappear")).toBeVisible();
  await page.getByText("See the file", { exact: true }).click(); await expect(page.locator("pre").first()).toContainText("LIVE: https://shop.example\n");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("a build step gets plain text and a code it can act on", async ({ request }) => {
  const bad = await request.post("/api/release-check", { form: { live: "127.0.0.1", preview: "x" }, headers: { accept: "text/plain" } });
  expect([422, 503]).toContain(bad.status()); expect(bad.headers()["content-type"]).toContain("text/plain");
});
