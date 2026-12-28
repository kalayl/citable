/**
 * Would this release hide the site from AI search? Reads the same pages on the live site and on a private copy of the new version.
 * Only what the release makes worse stops it. Faults that are already live are mentioned and left alone.
 */
import { normalizeUrl } from "./audit";
import { choosePages } from "./answers";
import { crawlerAccess, asksUsToStayOut, type CrawlerResult } from "./crawlers";
import { tameHtml } from "./html-guard";
import { pinnedRequest, type PinnedResponse } from "./http";
import { headerNoindex } from "./page-reading";
import { count } from "./report";
import { mapSite } from "./site-reading";
import { asksToSignIn, canonicalOf, emptyWithoutScripts, isHome, noindex, PRIVATE, robotsTextOf } from "./verdict";

export interface ReleaseProblem { id: string; title: string; detail: string; pages: string[] }
/** pass: nothing got worse. stop: the release would hide something. setup: we couldn't compare, and someone has to change a setting. */
export interface ReleaseResult { status: "pass" | "stop" | "setup"; headline: string; problems: ReleaseProblem[]; notes: string[]; compared: string[]; live: string | null; preview: string | null }
export interface Seen { /** Where the request ended up. */ url: string; status: number; html: string; robotsTags: string[] }
export type See = (url: string) => Promise<Seen | null>;
export interface LiveSite { robots: string | null; origin: string; paths: string[] }
export interface ReleaseTools { see: See; map: (baseUrl: string) => Promise<LiveSite> }

const MAX_PAGES = 12, AT_ONCE = 4;
const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const bare = (host: string) => host.replace(/^www\./, "");
const pathOf = (url: string) => { const u = new URL(url); return u.pathname + u.search; };

const toSeen = (r: PinnedResponse): Seen => ({ url: r.finalUrl, status: r.status, html: tameHtml(r.text), robotsTags: r.robotsTags });
export const realTools: ReleaseTools = {
  see: async url => {
    const once = () => pinnedRequest(url, { timeoutMs: 10_000, truncate: true }).then(toSeen).catch(() => null);
    const first = await once();
    if (first && first.status < 500) return first;
    // A new copy often fails its first request while it starts up.
    await new Promise(r => setTimeout(r, 2_000));
    return once();
  },
  map: async baseUrl => {
    const site = await mapSite(baseUrl);
    const chosen = choosePages(site.found.filter(u => !PRIVATE.test(new URL(u).pathname)), "", MAX_PAGES - 1);
    return { robots: site.robots, origin: site.origin, paths: ["/", ...new Set(chosen.map(pathOf))] };
  },
};
async function each<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) out.push(...await Promise.all(items.slice(i, i + AT_ONCE).map(work)));
  return out;
}

const RANK = { allowed: 0, unknown: 0, partial: 1, blocked: 2 };
/** What a new robots.txt does to the crawlers behind AI search, next to the file that is live now. */
export function compareRobots(before: string | null, after: string, urls: string[]): { problems: ReleaseProblem[]; notes: string[] } {
  const was = new Map((before === null ? [] : crawlerAccess(before, urls)).map(c => [c.token, c]));
  const now = crawlerAccess(after, urls), worse = (c: CrawlerResult) => RANK[c.access] > RANK[was.get(c.token)?.access ?? "allowed"];
  const more = (c: CrawlerResult) => c.access === "partial" && was.get(c.token)?.access === "partial" && c.blockedUrls.some(u => !was.get(c.token)!.blockedUrls.includes(u));
  const search = now.filter(c => c.purpose === "search"), shut = search.filter(c => c.access === "blocked" && worse(c)), partly = search.filter(c => c.access === "partial" && (worse(c) || more(c)));
  const problems: ReleaseProblem[] = [], notes: string[] = [];
  if (shut.length) problems.push({ id: "robots-blocks", title: `robots.txt would shut out ${shut.length === search.length ? "every AI search crawler" : list(shut.map(c => c.label))}`,
    detail: "Test servers often block all crawlers. Make sure that rule can't reach the live site.", pages: [] });
  if (partly.length) {
    const pages = [...new Set(partly.flatMap(c => c.blockedUrls.filter(u => !was.get(c.token)?.blockedUrls.includes(u))))];
    problems.push({ id: "robots-hides-pages", title: `robots.txt would hide ${count(pages.length, "page").toLowerCase()} from ${partly.length === search.length ? "AI search" : list(partly.map(c => c.label))}`, detail: "Check that each new Disallow rule is meant to cover these pages.", pages });
  }
  const already = search.filter(c => c.access === "blocked" && !worse(c));
  if (already.length) notes.push(`${list(already.map(c => c.label))} ${already.length === 1 ? "is" : "are"} already blocked on the live site.`);
  const training = now.filter(c => c.purpose === "training" && c.access === "blocked" && worse(c));
  if (training.length) notes.push(`This also blocks ${list(training.map(c => c.label))}. That doesn't affect AI search.`);
  return { problems, notes };
}

const setup = (headline: string, detail: string, live: string | null, preview: string | null): ReleaseResult => ({ status: "setup", headline, problems: [{ id: "setup", title: headline, detail, pages: [] }], notes: [], compared: [], live, preview });
function finish(problems: ReleaseProblem[], notes: string[], compared: string[], live: string | null, preview: string | null): ReleaseResult {
  return { status: problems.length ? "stop" : "pass", problems, notes, compared, live, preview,
    headline: problems.length ? problems.some(p => p.id === "robots-blocks") ? "Stop: this release would block AI search" : "Stop: this release would hide part of the site" : "Safe to launch: nothing gets hidden from AI search" };
}

export class ReleaseAddress extends Error {}
export async function checkRelease(input: { live?: string; preview?: string; robots?: string }, tools: ReleaseTools = realTools): Promise<ReleaseResult> {
  const read = (address: string | undefined, which: string) => {
    if (!address) return null;
    const site = normalizeUrl(address);
    if (!site) throw new ReleaseAddress(`The ${which} address isn't a public web address. Use one like https://example.com.`);
    return site.baseUrl;
  };
  const live = read(input.live, "live"), preview = read(input.preview, "preview");
  if (!preview && input.robots === undefined) throw new ReleaseAddress("Give the address of the new version, or the new robots.txt.");
  if (live && live === preview) throw new ReleaseAddress("The live address and the preview address are the same. Give the address of the new version.");
  const site = live ? await tools.map(live) : null;
  if (!preview) {
    const urls = (site?.paths ?? ["/"]).map(p => new URL(p, site?.origin ?? "https://example.com").href);
    const { problems, notes } = compareRobots(site?.robots ?? null, input.robots!, urls);
    return finish(problems, notes, site ? urls : [], live, null);
  }

  const host = new URL(preview).host, robotsAnswer = await tools.see(`${preview}/robots.txt`), home = await tools.see(`${preview}/`);
  if (!home) return setup("The preview didn't answer", "Check the address, and that the new version has finished starting.", live, preview);
  const landed = new URL(home.url).host;
  if (site && bare(landed) === bare(new URL(site.origin).host)) return setup("The preview sends visitors to the live site", "We'd be comparing the live site with itself. Turn that redirect off for previews.", live, preview);
  if ([401, 403].includes(home.status) || bare(landed) !== bare(host) || asksToSignIn(home.url)) return setup("The preview is locked", "It asks visitors to sign in, so we can't read it. Make previews public, or check only your robots.txt file.", live, preview);
  const previewOrigin = new URL(home.url).origin;
  const robotsText = input.robots ?? robotsTextOf(robotsAnswer && { status: robotsAnswer.status, text: robotsAnswer.html });
  if (asksUsToStayOut(robotsText, "/")) return setup("The preview asks LLMScoreBot to stay out", "Remove the rule for LLMScoreBot from the new robots.txt, then run this again.", live, preview);

  const paths = site?.paths ?? (await tools.map(preview)).paths;
  const liveUrl = (path: string) => new URL(path, site?.origin ?? previewOrigin).href;
  const pairs = await each(paths, async path => {
    const [before, after] = await Promise.all([site ? tools.see(liveUrl(path)) : null, path === "/" ? home : asksUsToStayOut(robotsText, path) ? null : tools.see(previewOrigin + path)]);
    return { url: liveUrl(path), before: before?.status === 200 && !asksToSignIn(before.url) ? before : null, after };
  });
  const known = site ? pairs.filter(p => p.before) : pairs, both = known.filter(p => p.after?.status === 200);
  if (site && !known.length) return setup("We couldn't read the live site", "Its server may be turning our checker away. Allow LLMScoreBot, then run this again.", live, preview);
  const notes: string[] = [], problems: ReleaseProblem[] = [];

  if (robotsText === null) notes.push("We couldn't read robots.txt on the preview, so it wasn't checked.");
  else { const r = compareRobots(site?.robots ?? null, robotsText, known.map(p => p.url)); problems.push(...r.problems); notes.push(...r.notes); }
  const add = (id: string, found: typeof pairs, title: string, detail: string) => { if (found.length) problems.push({ id, title, detail, pages: found.map(p => p.url) }); };
  const pages = (n: number, one: string, many: string) => n === 1 ? `One page would ${one}` : `${n} pages would ${many}`;
  const gone = known.filter(p => p.after && p.after.status !== 200), silent = known.filter(p => !p.after);
  add("pages-gone", gone, pages(gone.length, "disappear", "disappear"), "They open on the live site but not in the new version. Bring them back, or redirect each one to its closest replacement.");
  if (silent.length) notes.push(`${count(silent.length, "page")} didn't answer in time on the preview.`);
  const became = (test: (page: Seen) => boolean) => both.filter(p => test(p.after!) && !(p.before && test(p.before)));

  // Hosts mark every preview "noindex" in a header, robots.txt included, and don't on the live address. A header on some pages only is the site's own doing.
  const everywhere = !!robotsAnswer && headerNoindex(robotsAnswer.robotsTags) && both.every(p => headerNoindex(p.after!.robotsTags));
  if (everywhere) notes.push("Your host marks the whole preview “noindex”, which is normal. We ignored that.");
  const hidden = became(p => noindex(p.html) || (!everywhere && headerNoindex(p.robotsTags)));
  add("noindex", hidden, pages(hidden.length, "ask search engines not to list it", "ask search engines not to list them"), "Remove the noindex setting before launch. If only your test version has it, make sure the live build doesn't.");
  const empty = became(p => emptyWithoutScripts(p.html));
  add("empty", empty, pages(empty.length, "be almost empty until scripts run", "be almost empty until scripts run"), "Many AI crawlers read only the first response. Send the main text in it.");
  const walled = became(p => asksToSignIn(p.url));
  add("sign-in", walled, pages(walled.length, "ask visitors to sign in", "ask visitors to sign in"), "AI crawlers can't sign in.");
  const copies = became(p => { const c = canonicalOf({ url: p.url, status: 200, html: p.html }); return !!c && isHome(c) && !isHome(p.url); });
  add("canonical-home", copies, pages(copies.length, "say it is a copy of the homepage", "say they are copies of the homepage"), "Point each page's canonical tag at its own address.");
  return finish(problems, notes, known.map(p => p.url), live, preview);
}

export function releaseText(r: ReleaseResult): string {
  return [`# ${r.headline}`, "", ...r.problems.flatMap(p => [...(r.status === "setup" ? [p.detail] : [`- ${p.title}. ${p.detail}`]), ...p.pages.slice(0, 10).map(u => `  - ${u}`), ...(p.pages.length > 10 ? [`  - and ${p.pages.length - 10} more`] : [])]),
    ...(r.notes.length ? ["", ...r.notes.map(n => `Note: ${n}`)] : []), ...(r.compared.length ? ["", r.preview ? `Compared ${count(r.compared.length, "page").toLowerCase()}.` : `Tested against ${count(r.compared.length, "live page").toLowerCase()}.`] : [])].join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
