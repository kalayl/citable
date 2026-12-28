import type { Page } from "@playwright/test";
import { buildVerdict } from "../../lib/verdict";
import type { Report } from "../../lib/report";
import type { CrawlContext, PageData } from "../../lib/types";

const text = "<p>" + "Clear words about looking after land. ".repeat(20) + "</p>";
export const page = (origin: string, path: string, head = "", body = `<h1>Heading</h1>${text}`): PageData => ({ url: origin + path, status: 200,
  html: `<html><head>${/<title/.test(head) ? "" : `<title>Page ${path}</title>`}<meta name="description" content="About">${head}</head><body>${body}</body></html>` });
export function report(domain: string, pages: PageData[], robots = ""): Report {
  const verdict = buildVerdict({ ctx: { baseUrl: `https://${domain}`, domain, homepage: pages[0], samplePages: pages.slice(1), sitemapUrls: pages.map(p => p.url) } as CrawlContext, categories: [], robots: { status: 200, text: robots } });
  return { domain, url: `https://${domain}`, crawledAt: new Date().toISOString(), pagesCrawled: pages.length, verdict };
}
const n = "https://news.example", s = "https://shop.example";
export const blocked = report("news.example", [page(n, "/", "", text)], ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "PerplexityBot"].map(b => `User-agent: ${b}\nDisallow: /`).join("\n\n"));
const copy = `<link rel="canonical" href="${s}/">`;
export const faults = report("shop.example", [page(s, "/"), ...["/baskets", "/delivery", "/about-our-family-farm-shop", "/contact"].map(p => page(s, p, copy)), page(s, "/jam", "<title>Shop</title>"), page(s, "/honey", "<title>Shop</title>")]);
export const clean = report("good.example", [page("https://good.example", "/"), page("https://good.example", "/a")]);
export async function serve(p: Page, result: Report) {
  await p.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  await p.route("**/api/audit", route => route.fulfill({ json: result }));
  await p.route("**/api/audit/*?view=report", route => route.fulfill({ json: result }));
}
