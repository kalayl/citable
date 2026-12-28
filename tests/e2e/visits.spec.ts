import { expect, test } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { page as html, report, serve } from "./fixtures";
import { buildVerdict } from "../../lib/verdict";

const line = (ip: string, agent: string, status = 200, path = "/prices") => `${ip} - - [10/Oct/2026:13:55:36 +0000] "GET ${path} HTTP/1.1" ${status} 5 "-" "${agent}"`;
const log = [...Array(6).fill(line("20.42.10.176", "OAI-SearchBot/1.4", 403)), ...Array(3).fill(line("9.9.9.9", "OAI-SearchBot/1.4")), ...Array(4).fill(line("3.3.3.3", "ClaudeBot/1.0")), line("8.8.8.8", "Mozilla/5.0 Chrome", 200, "/private?email=a@b.example")].join("\n");
test("a log is read on the device and only crawler addresses leave it", async ({ page }) => {
  let sent = "";
  await page.route("**/api/visits", route => { sent = route.request().postData()!; return route.fulfill({ json: { answers: { "OAI-SearchBot 20.42.10.176": "listed", "OAI-SearchBot 9.9.9.9": "unlisted", "ClaudeBot 3.3.3.3": "listed" } } }); });
  await page.goto("/visits");
  await page.locator('input[type="file"]').setInputFiles({ name: "access.log.gz", mimeType: "application/gzip", buffer: gzipSync(log) });
  await expect(page.getByRole("heading", { name: "Your server is turning away ChatGPT search" })).toBeFocused();
  expect(JSON.parse(sent).visitors).toEqual([{ token: "OAI-SearchBot", address: "20.42.10.176" }, { token: "OAI-SearchBot", address: "9.9.9.9" }, { token: "ClaudeBot", address: "3.3.3.3" }]);
  expect(sent).not.toMatch(/8\.8\.8\.8|private|prices/);
  await expect(page.getByText("6 real. 3 not on the company's list. The real ones: 6 refused.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("pasted lines work, and trouble is explained", async ({ page }) => {
  await page.route("**/api/visits", route => route.fulfill({ status: 429, json: { error: "Too many checks at once. Wait a minute, then try again." } }));
  await page.goto("/visits"); await page.getByText("Or paste some lines").click();
  await page.getByLabel("Log lines").fill("nothing here"); await page.getByRole("button", { name: "Check these lines" }).click();
  await expect(page.getByRole("heading", { name: "No AI crawler names in this log" })).toBeVisible();
  await page.getByRole("button", { name: "Check another log" }).click(); await page.getByText("Or paste some lines").click();
  await page.getByLabel("Log lines").fill(log); await page.getByRole("button", { name: "Check these lines" }).click();
  await expect(page.locator(".visits-error")).toHaveText(/Wait a minute/);
});
test("a server that refuses a name shows on the map and as the first fix", async ({ page }) => {
  const r = report("wall.example", [html("https://wall.example", "/")]);
  r.verdict = buildVerdict({ ctx: { baseUrl: "https://wall.example", domain: "wall.example", homepage: html("https://wall.example", "/"), samplePages: [], sitemapUrls: [] }, categories: [], robots: { status: 200, text: "" }, server: { url: "https://wall.example/", names: [{ token: "OAI-SearchBot", label: "ChatGPT search", answer: "refused", status: 403 }, { token: "Claude-User", label: "Claude", answer: "served", status: 200 }] } });
  await serve(page, r); await page.goto("/report/wall.example");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The server may be turning AI search away");
  await expect(page.locator(".map-names")).toContainText("ChatGPT may be turned away by the server");
  await expect(page.getByRole("heading", { name: "The server turns away visitors named OAI-SearchBot" })).toBeVisible();
});
