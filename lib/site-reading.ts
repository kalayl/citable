/** Reads for the assistant tools that look at one page, or search a few. Follows any robots.txt rule written for LLMScoreBot. */
import { fetchSitemapUrls } from "./audit";
import { choosePages } from "./answers";
import { asksUsToStayOut } from "./crawlers";
import { tameHtml } from "./html-guard";
import { matchAll, pinnedFetch, pinnedRequest, type PinnedResponse } from "./http";
import { safeUrl } from "./safety";
import type { PageData } from "./types";
import { robotsTextOf } from "./verdict";

export type Robots = { status: number; text: string } | null;
export class StayOut extends Error {}
/** Googlebot's published limit, and more than any test we know of has seen another AI crawler use. */
export const PAGE_BYTES = 2_000_000;
const MAX_PAGES = 8;

const readRobots = (origin: string): Promise<Robots> => pinnedFetch(`${origin}/robots.txt`).catch(() => null);
const pathOf = (url: string) => { const u = new URL(url); return u.pathname + u.search; };

export async function openPage(url: string): Promise<{ page: PinnedResponse; robots: Robots }> {
  const asked = safeUrl(url), first = await readRobots(asked.origin);
  if (asksUsToStayOut(robotsTextOf(first), pathOf(asked.href))) throw new StayOut();
  const page = await pinnedRequest(asked.href, { timeoutMs: 10_000, maxBytes: PAGE_BYTES, truncate: true });
  const landed = new URL(page.finalUrl).origin;
  const robots = landed === asked.origin ? first : await readRobots(landed);
  return { page: { ...page, text: tameHtml(page.text) }, robots };
}

export interface SiteMap { robots: string | null; robotsFile: Robots; home: PageData | null; /** Page addresses from the homepage's links and the sitemap, without the homepage. */ found: string[]; origin: string }
/** The homepage, and every page address it or the sitemap gives. */
export async function mapSite(baseUrl: string): Promise<SiteMap> {
  const [robots, home, listed] = await Promise.all([readRobots(baseUrl), pinnedFetch(`${baseUrl}/`).catch(() => null), fetchSitemapUrls(baseUrl)]);
  const rules = robotsTextOf(robots);
  if (asksUsToStayOut(rules, "/")) throw new StayOut();
  const origin = home ? new URL(home.finalUrl).origin : baseUrl, bare = (host: string) => host.replace(/^www\./, "");
  const homePage: PageData | null = home?.status === 200 && home.text ? { url: home.finalUrl, status: 200, html: tameHtml(home.text), ...(home.robotsTags ? { robotsTags: home.robotsTags } : {}) } : null;
  const links = homePage ? matchAll(/<a\s[^>]*?href\s*=\s*["']([^"'#]+)["']/gi, homePage.html).flatMap(m => { try { return [new URL(m[1].replace(/&amp;/g, "&"), homePage.url).href]; } catch { return []; } }) : [];
  const found = [...new Set([...links, ...listed])].filter(url => {
    try { const u = safeUrl(url); return bare(u.host) === bare(new URL(origin).host) && u.pathname !== "/" && !/\.(css|js|png|jpe?g|webp|gif|svg|ico|pdf|xml|zip|mp4|json|txt)$/i.test(u.pathname) && !asksUsToStayOut(rules, pathOf(url)); } catch { return false; }
  });
  return { robots: rules, robotsFile: robots, home: homePage, found, origin };
}

/** The homepage and up to seven more pages, chosen by how well their addresses fit the question. */
export async function searchPages(baseUrl: string, question: string): Promise<{ pages: PageData[]; known: number }> {
  const { home, found } = await mapSite(baseUrl);
  const chosen = choosePages(found, question, MAX_PAGES - 1);
  const pages: PageData[] = home ? [home] : [];
  for (let i = 0; i < chosen.length; i += 4) {
    const read = await Promise.all(chosen.slice(i, i + 4).map(url => pinnedFetch(url).catch(() => null)));
    for (const res of read) if (res?.status === 200 && res.text && !pages.some(p => p.url === res.finalUrl)) pages.push({ url: res.finalUrl, status: 200, html: tameHtml(res.text) });
  }
  return { pages, known: found.length + (home ? 1 : 0) };
}
