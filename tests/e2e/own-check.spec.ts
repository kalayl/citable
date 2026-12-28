import { test, expect } from "@playwright/test";
import { buildVerdict } from "../../lib/verdict";
import type { CrawlContext, PageData } from "../../lib/types";

// We ask other people to pass this check, so our own pages must pass it first.
test("LLMScore passes its own check", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  const pages: PageData[] = [];
  for (const url of urls) { const res = await request.get(new URL(url).pathname); pages.push({ url: new URL(url).href, status: res.status(), html: await res.text() }); }
  const robots = await (await request.get("/robots.txt")).text();
  const v = buildVerdict({ ctx: { baseUrl: "https://llmscore.io", domain: "llmscore.io", homepage: pages[0], samplePages: pages.slice(1), sitemapUrls: urls } as CrawlContext, categories: [], robots: { status: 200, text: robots } });
  expect(v.fixes).toEqual([]);
  expect(v.tips).toEqual([]);
  expect(v.status).toBe("good");
});
