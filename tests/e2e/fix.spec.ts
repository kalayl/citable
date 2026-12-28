import { expect, test, type Page } from "@playwright/test";
const lines = [{ kind: "same", text: "User-agent: GPTBot" }, { kind: "out", text: "User-agent: OAI-SearchBot" }, { kind: "same", text: "Disallow: /" }, { kind: "in", text: "# Lets AI search read this site. Training crawlers are separate." }, { kind: "in", text: "User-agent: OAI-SearchBot" }, { kind: "in", text: "Allow: /" }];
export async function serveFix(page: Page) {
  await page.route("**/api/repair?*", r => r.fulfill({ json: { domain: "shop.example", headline: "ChatGPT search is blocked from this site", fixes: [{ id: "search-crawlers-blocked", title: "x" }], robots: { text: "User-agent: GPTBot\nDisallow: /\n", lines } } }));
  await page.route("**/api/repair/repos?*", r => r.fulfill({ json: { repos: [{ name: "me/shop", private: false, likely: true }, { name: "me/other", private: true, likely: false }] } }));
  await page.route("**/api/repair/plan", r => r.fulfill({ json: { changes: [{ path: "public/robots.txt", title: "robots.txt turns away ChatGPT search", why: "Lets the AI search crawlers in. Rules for training crawlers and everyone else stay as they are.", ask: false, lines }, { path: "public/old.html", title: "One page", why: "Lets search engines list this page. Leave it out if the page is meant to be hidden.", ask: true, lines: [{ kind: "out", text: '<meta name="robots" content="noindex">' }] }], left: [{ title: "Two pages have no title", detail: "Give each page a title that says what it is for." }] } }));
}
test("a fix goes from the corrected file to a pull request, with only the ticked files", async ({ page }) => {
  let sent = ""; await page.setViewportSize({ width: 390, height: 844 }); await serveFix(page);
  await page.route("**/api/repair/open", r => { sent = r.request().postData()!; return r.fulfill({ json: { url: "https://github.com/me/shop/pull/7" } }); });
  await page.goto("/fix?site=shop.example"); await expect(page.getByRole("heading", { name: "Your corrected robots.txt" })).toBeVisible(); await expect(page.getByRole("button", { name: "Connect a public repository" })).toBeVisible();
  await page.goto("/fix?site=shop.example&connected"); await expect(page.getByLabel("Repository for shop.example")).toHaveValue("me/shop"); await page.getByRole("button", { name: "Show the change" }).click();
  await expect(page.getByRole("checkbox", { name: "public/robots.txt" })).toBeChecked(); await expect(page.getByRole("checkbox", { name: "public/old.html" })).not.toBeChecked(); await expect(page.getByText("Two pages have no title.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Open the pull request" }).click(); await expect(page.getByRole("link", { name: "See the pull request" })).toHaveAttribute("href", "https://github.com/me/shop/pull/7"); expect(JSON.parse(sent)).toEqual({ site: "shop.example", repo: "me/shop", paths: ["public/robots.txt"] });
});
