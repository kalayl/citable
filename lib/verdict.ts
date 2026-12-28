/**
 * The plain answer a visitor sees: can AI search reach and read this site, and what should change?
 * Only clear faults become fixes. Matters of taste become tips, and anything untested is named as untested.
 */
import type { AuditResult, CategoryResult, CrawlContext, PageData } from "./types";
import { stripTags } from "./http";
import { staticElements, jsonLdBlocks } from "./auditors/static-elements";
import { metadataValues, titleValues } from "./auditors/brand-identity";
import { allowLines, crawlerAccess } from "./crawlers";
import { headerNoindex } from "./page-reading";
import { count, refusedByServer, VERDICT_VERSION, type Report, type ServerAccess, type Verdict, type VerdictFix, type VerdictQuestion, type VerdictStatus, type VerdictTip } from "./report";
export type { Report, Verdict } from "./report";

const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const urls = (pages: PageData[]) => pages.map(p => p.url);
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Nearly no text, plus a sign that scripts are expected to supply it. Short static pages are left alone.
 * Uses the parser throughout: page text is untrusted, and patterns that backtrack across it can be made very slow.
 */
export function emptyWithoutScripts(html: string): boolean {
  if (!staticElements(html, "script").length) return false;
  const notes = staticElements(html, "noscript").map(n => stripTags(n.rawText.slice(0, 5000)));
  const words = wordCount(stripTags(html)) - wordCount(notes.join(" ")) - wordCount(titleValues(html).join(" "));
  if (words >= 40) return false;
  const emptyRoot = staticElements(html, "#root, #app, #__next, #__nuxt, #svelte").some(n => !n.text.trim());
  return emptyRoot || notes.some(note => /javascript/i.test(note));
}
export function noindex(html: string, names = ["robots", "googlebot"]): boolean {
  return names.some(name => metadataValues(html, "name", name).some(v => /(^|[\s,])(noindex|none)([\s,]|$)/i.test(v)));
}
export function canonicalOf(page: PageData): string | null {
  const href = staticElements(page.html, "link").find(n => n.getAttribute("rel")?.toLowerCase().split(/\s+/).includes("canonical"))?.getAttribute("href")?.trim();
  if (!href) return null;
  try { return new URL(href, page.url).href; } catch { return null; }
}
export const isHome = (url: string) => /^\/(index\.\w+|home\/?)?$/i.test(new URL(url).pathname);
/** /en or /en-gb is often a deliberate copy of the homepage. */
const isLocaleHome = (url: string) => /^\/[a-z]{2}([-_][a-z]{2})?\/?$/i.test(new URL(url).pathname);

const SIGN_IN = /(^|\/)(log-?in|sign-?in|sso|auth)(\/|\.\w+$|$)/i;
/** Pages nobody expects to find in search: signing in, paying, managing an account. Blocking them is good practice. */
export const PRIVATE = /(^|\/)(log-?in|log-?out|sign-?in|sign-?up|sign-?out|register|sso|auth|account|my-account|cart|basket|checkout|admin|wp-admin|password)(\/|\.\w+$|$)/i;
const pathOf = (url: string) => new URL(url).pathname;
export const asksToSignIn = (url: string) => SIGN_IN.test(pathOf(url)) || /^(login|signin|auth|accounts|sso)\./i.test(new URL(url).hostname);

export interface VerdictInput { ctx: CrawlContext; categories: CategoryResult[]; robots: { status: number; text: string } | null; server?: ServerAccess | null }

/** null when robots.txt couldn't be read. A missing file is "", which allows everything. */
export function robotsTextOf(robots: VerdictInput["robots"]): string | null {
  if (!robots || (robots.status !== 404 && robots.status !== 410 && (robots.status !== 200 || /<html[\s>]/i.test(robots.text.slice(0, 500))))) return null;
  return robots.status === 200 ? robots.text : "";
}
export function buildVerdict({ ctx, categories, robots, server }: VerdictInput): Verdict {
  const receipts = ctx.panel?.receipts ?? [];
  const walled = receipts.filter(r => r.outcome === "ok" && r.finalUrl && asksToSignIn(r.finalUrl) && !PRIVATE.test(pathOf(r.requestedUrl))).map(r => r.requestedUrl);
  const read = [ctx.homepage, ...ctx.samplePages].filter((p): p is PageData => !!p);
  const open = read.filter(p => !(PRIVATE.test(pathOf(p.url)) || asksToSignIn(p.url)));
  const pages = open.length ? open : read.slice(0, 1);
  const pageUrls = [...new Set(urls(pages))];
  const robotsText = robotsTextOf(robots);
  const crawlers = crawlerAccess(robotsText, pageUrls);
  const search = crawlers.filter(c => c.purpose === "search");
  const blocked = search.filter(c => c.access === "blocked");
  const partial = search.filter(c => c.access === "partial");
  const samples = (key: string) => categories.find(c => c.key === key)?.statusSamples ?? [];
  const fixes: Record<"reach" | "read" | "clear", VerdictFix[]> = { reach: [], read: [], clear: [] };
  const tips: VerdictTip[] = [];
  const working: string[] = [];

  // 1. Reach
  if (blocked.length) fixes.reach.push({
    id: "search-crawlers-blocked", askIfDeliberate: true,
    title: blocked.length === search.length ? "robots.txt turns away every AI search crawler" : `robots.txt turns away ${list(blocked.map(c => c.label))}`,
    detail: "You can block AI training and still appear in AI search, because they use separate crawlers. To let the search crawlers in, replace any rules for them in robots.txt with these lines.",
    pages: [], change: allowLines(robotsText!, blocked.map(c => c.token), pageUrls),
  });
  if (partial.length) {
    const affected = [...new Set(partial.flatMap(c => c.blockedUrls))];
    fixes.reach.push({ id: "search-crawlers-partly-blocked", askIfDeliberate: true,
      title: `robots.txt hides ${count(affected.length, "page").toLowerCase()} from ${partial.length === search.length ? "AI search" : list(partial.map(c => c.label))}`,
      detail: "Check that each Disallow rule covering these pages is meant to be there.", pages: affected });
  }
  const hidden = pages.filter(p => noindex(p.html));
  if (hidden.length) fixes.reach.push({ id: "noindex", askIfDeliberate: true,
    title: hidden.some(p => isHome(p.url)) ? "The homepage tells search engines not to list it" : `${count(hidden.length, "page")} ${hidden.length === 1 ? "tells" : "tell"} search engines not to list ${hidden.length === 1 ? "it" : "them"}`,
    detail: "Remove the noindex setting from any page you want found.", pages: urls(hidden), change: '<meta name="robots" content="index, follow">' });

  const headerHidden = pages.filter(p => !hidden.includes(p) && headerNoindex(p.robotsTags));
  if (headerHidden.length) fixes.reach.push({ id: "noindex-header", askIfDeliberate: true,
    title: `The server tells search engines not to list ${headerHidden.some(p => isHome(p.url)) ? "the homepage" : count(headerHidden.length, "page").toLowerCase()}`,
    detail: "It does this in a response header called X-Robots-Tag, which doesn't show in the page itself. Remove noindex from that header in your hosting, server or CDN settings.", pages: urls(headerHidden) });
  const turnedAway = refusedByServer(server);
  if (turnedAway.length) fixes.reach.push({ id: "server-refuses", askIfDeliberate: true,
    title: `The server turns away visitors named ${list(turnedAway.map(n => n.token))}`,
    detail: `We asked for ${isHome(server!.url) ? "the homepage" : "this page"} with and without ${turnedAway.length === 1 ? "this name" : "each name"}, saying it was us. The server only refused when the name was there, so a firewall, CDN or bot setting is probably blocking it. It may still let the real crawler in by its address, and your server log will show that. Look for a setting that blocks AI bots, and allow the ones that feed AI search.`, pages: [] });
  else if (server?.names.length && server.names.every(n => n.answer === "served")) working.push("The server answers visitors that use AI crawlers' names");

  // 2. Read
  if (walled.length) fixes.read.push({ id: "sign-in-wall", askIfDeliberate: true,
    title: walled.some(isHome) ? `The homepage${walled.length > 1 ? ` and ${count(walled.length - 1, "other page").toLowerCase()} ask` : " asks"} visitors to sign in` : `${count(walled.length, "page asks", "pages ask")} visitors to sign in`,
    detail: `AI crawlers can't sign in, so they can't read ${walled.length === 1 ? "this page" : "these pages"}. Make ${walled.length === 1 ? "it" : "them"} public, or leave ${walled.length === 1 ? "it" : "them"} out of the sitemap and menus.`, pages: walled });
  const empty = pages.filter(p => emptyWithoutScripts(p.html));
  if (empty.length) fixes.read.push({ id: "needs-javascript",
    title: `${empty.some(p => isHome(p.url)) && empty.length === 1 ? "The homepage is" : count(empty.length, "page") + (empty.length === 1 ? " is" : " are")} almost empty until scripts run`,
    detail: "Many AI crawlers read only the first response from the server. Send the main text in that response, using server rendering or static pages.", pages: urls(empty) });
  else if (pages.length) working.push("Page text is there without running scripts");
  const noHeading = pages.filter(p => !staticElements(p.html, "h1").length);
  if (noHeading.length) tips.push({ id: "main-heading", text: `${count(noHeading.length, "page has", "pages have")} no main heading (h1).` });
  else if (pages.length) working.push("Every page read has a main heading");

  // 3. Clear
  const copies = pages.filter(p => { const c = canonicalOf(p); return c && new URL(c).origin === new URL(p.url).origin && isHome(c) && !isHome(p.url) && !isLocaleHome(p.url); });
  if (copies.length) fixes.clear.push({ id: "canonical-home",
    title: `${count(copies.length, "page says it is a copy", "pages say they are copies")} of the homepage`,
    detail: "Their canonical tag points at the homepage, so search engines may skip them. Point each page's canonical tag at its own address.",
    pages: urls(copies), change: copies.map(p => new URL(p.url)).map(u => `<link rel="canonical" href="${u.origin}${u.pathname}">`).join("\n") });
  const untitled = pages.filter(p => !titleValues(p.html).some(Boolean));
  if (untitled.length) fixes.clear.push({ id: "title-missing", title: `${count(untitled.length, "page has", "pages have")} no title`, detail: "Give each page a title that says what it is for.", pages: urls(untitled) });
  const byTitle = new Map<string, Map<string, PageData>>();
  for (const page of pages) {
    const title = titleValues(page.html).find(Boolean)?.trim().toLowerCase();
    if (!title) continue;
    const u = new URL(page.url);
    (byTitle.get(title) ?? byTitle.set(title, new Map()).get(title)!).set(u.origin + u.pathname.replace(/\/$/, ""), page);
  }
  const repeated = [...byTitle.values()].filter(group => group.size > 1).flatMap(group => [...group.values()]);
  if (repeated.length) fixes.clear.push({ id: "title-repeated", title: `${count(repeated.length, "page")} share a title with another page`, detail: "Give each page its own title, so search can tell them apart.", pages: urls(repeated) });
  if (pages.length && !untitled.length && !repeated.length) working.push("Every page read has its own title");
  const badData = pages.filter(p => jsonLdBlocks(p.html).some(b => { try { JSON.parse(b); return false; } catch { return true; } }));
  if (badData.length) fixes.clear.push({ id: "structured-data-broken", title: `${count(badData.length, "page has", "pages have")} structured data that can't be read`, detail: "The JSON-LD on these pages isn't valid JSON, so search engines ignore it. Correct the JSON or remove the block.", pages: urls(badData) });
  const deadLinks = samples("sitemap").filter(s => s.outcome === "missing").map(s => s.url);
  if (deadLinks.length) fixes.clear.push({ id: "sitemap-dead-links", title: `The sitemap lists ${count(deadLinks.length, "page").toLowerCase()} that ${deadLinks.length === 1 ? "doesn't" : "don't"} exist`, detail: "Remove these addresses from the sitemap, or restore the pages.", pages: deadLinks });
  else if (samples("sitemap").some(s => s.outcome === "ok")) working.push("The sitemap addresses we tried all work");
  const deadImages = samples("og-cards").filter(s => s.outcome === "missing").map(s => s.url);
  if (deadImages.length) fixes.clear.push({ id: "share-image-missing", title: `${count(deadImages.length, "share image is", "share images are")} missing`, detail: "The og:image address returns “not found”. Point it at an image that exists.", pages: deadImages });

  const noDescription = pages.filter(p => !metadataValues(p.html, "name", "description").some(v => v.trim()));
  if (noDescription.length) tips.push({ id: "description", text: `${count(noDescription.length, "page has", "pages have")} no description for search results.` });
  if (!ctx.sitemapUrls.length) tips.push({ id: "sitemap", text: "We didn't find a sitemap. One helps search engines find every page." });
  const deadReferences = samples("llms-txt").filter(s => s.outcome === "missing").length;
  if (deadReferences) tips.push({ id: "llms-txt", text: `llms.txt links to ${count(deadReferences, "page").toLowerCase()} that ${deadReferences === 1 ? "doesn't" : "don't"} exist. The file is optional, but its links should work.` });

  const pagesFailed = receipts.filter(r => r.outcome === "failed").map(r => ({ url: r.requestedUrl,
    reason: r.status === 403 || r.status === 401 || r.status === 429 ? "The site refused our crawler" : r.status ? `The site answered with error ${r.status}` : "The page didn't load in time" }));

  const allowedNames = search.filter(c => c.access === "allowed").map(c => c.label);
  if (robotsText !== null && !blocked.length && !partial.length) working.unshift("robots.txt lets every AI search crawler in");
  else if (allowedNames.length) working.unshift(`robots.txt lets in ${list(allowedNames)}`);

  const training = crawlers.filter(c => c.purpose === "training"), trainingBlocked = training.filter(c => c.access === "blocked").length;
  const trainingNote = robotsText === null ? "" : trainingBlocked === training.length ? " AI training crawlers are blocked too, which is a separate choice." : trainingBlocked ? ` ${count(trainingBlocked, "AI training crawler is", "AI training crawlers are")} blocked, which is a separate choice.` : "";
  const toFix = (n: number) => `${n} to fix`;
  const question = (id: "read" | "clear", text: string, good: string): VerdictQuestion => {
    const found = fixes[id];
    return { id, question: text, status: found.length ? "fix" : "good", label: found.length ? toFix(found.length) : "Good", answer: found.length ? found.map(f => f.title).join(". ") + "." : good };
  };
  const reach: VerdictQuestion = { id: "reach", question: "Can AI search reach it?",
    status: robotsText === null ? "unknown" : blocked.length ? "blocked" : fixes.reach.length ? "fix" : "good",
    label: robotsText === null ? "Couldn't check" : blocked.length ? "Blocked" : fixes.reach.length ? toFix(fixes.reach.length) : "Yes",
    answer: (robotsText === null ? "We couldn't read robots.txt, so we can't say which crawlers are allowed." : fixes.reach.length ? fixes.reach.map(f => f.title).join(". ") + "." : `robots.txt lets every AI search crawler in${server?.names.length && server.names.every(n => n.answer === "served") ? ", and the server answers visitors using their names" : ""}.`) + trainingNote };

  const all = [...fixes.reach, ...fixes.read, ...fixes.clear];
  const onlyServer = turnedAway.length > 0 && fixes.reach.length === 1;
  const status: VerdictStatus = blocked.length ? "blocked" : all.length ? "fix" : robotsText === null ? "unknown" : "good";
  const things = count(all.length, "thing").toLowerCase();
  const headline = status === "blocked"
    ? blocked.length === search.length ? "AI search is blocked from this site" : `${list(blocked.map(c => c.label))} ${blocked.length === 1 ? "is" : "are"} blocked from this site`
    : status === "unknown" ? "We couldn't check which AI crawlers are allowed"
    : status === "good" ? "AI search can reach and read this site"
    : onlyServer ? "The server may be turning AI search away"
    : fixes.reach.length ? `Part of this site is hidden from AI search` : `AI search can reach this site, with ${things} to fix`;
  const summary = status === "blocked" ? "The site's robots.txt file turns away crawlers that feed AI search answers. Sort this out first."
    : status === "unknown" ? "robots.txt didn't load properly. The rest of the check is below."
    : status === "good" ? `We found nothing to fix on the ${pages.length === 1 ? "page" : `${pages.length} pages`} we read.`
    : onlyServer ? "robots.txt lets AI search in, but the server refused a visitor using a crawler's name. Check your firewall first."
    : fixes.reach.length ? "Check whether these settings are deliberate, then work down the list." : "Start at the top. Each fix says which pages it affects.";

  return { version: VERDICT_VERSION, ...(server ? { server } : {}), status, headline, summary, crawlers, fixes: all, tips, working, pagesRead: pageUrls, pagesFailed,
    questions: [reach, question("read", "Can it read the pages?", "The text is there without running scripts."), question("clear", "Are the pages clear?", "Titles, page addresses and structured data have no errors."),
      { id: "mention", question: "Does AI mention it?", status: "unknown", label: "Not checked", answer: "This check reads your site, not AI answers. Finding out needs real questions put to ChatGPT, Perplexity and Google." }] };
}

export function toReport(result: AuditResult): Report {
  if (!result.verdict) throw new Error("Audit has no verdict");
  return { domain: result.domain, url: result.url, crawledAt: result.crawledAt, pagesCrawled: result.pagesCrawled, verdict: result.verdict };
}
