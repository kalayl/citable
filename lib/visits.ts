/**
 * Reads server logs for visits that use an AI crawler's name. Runs in the browser as well as on the server,
 * so a visitor's log never has to leave their computer: only the addresses to check are sent.
 */
import type { CrawlerPurpose } from "./crawlers";
import { count } from "./report";

export interface Visitor { token: string; /** For use in a sentence. */ name: string; label: string; purpose: CrawlerPurpose; /** The company's own list of addresses. */ list?: string }
/** Lists read from each company's crawler page, December 2026. Meta publishes none in this form. */
export const VISITORS: readonly Visitor[] = [
  { token: "OAI-SearchBot", name: "ChatGPT search", label: "ChatGPT search", purpose: "search", list: "https://openai.com/searchbot.json" },
  { token: "Claude-SearchBot", name: "Claude search", label: "Claude search", purpose: "search", list: "https://claude.com/crawling/bots.json" },
  { token: "PerplexityBot", name: "Perplexity search", label: "Perplexity", purpose: "search", list: "https://www.perplexity.ai/perplexitybot.json" },
  { token: "Googlebot", name: "Google", label: "Google Search and AI Overviews", purpose: "search", list: "https://developers.google.com/static/crawling/ipranges/common-crawlers.json" },
  { token: "Bingbot", name: "Bing", label: "Bing and Copilot", purpose: "search", list: "https://www.bing.com/toolbox/bingbot.json" },
  { token: "Applebot", name: "Apple", label: "Siri and Spotlight", purpose: "search", list: "https://search.developer.apple.com/applebot.json" },
  { token: "ChatGPT-User", name: "ChatGPT", label: "ChatGPT, opening a page for a user", purpose: "user", list: "https://openai.com/chatgpt-user.json" },
  { token: "Claude-User", name: "Claude", label: "Claude, opening a page for a user", purpose: "user", list: "https://claude.com/crawling/bots.json" },
  { token: "Perplexity-User", name: "Perplexity", label: "Perplexity, opening a page for a user", purpose: "user", list: "https://www.perplexity.ai/perplexity-user.json" },
  { token: "MistralAI-User", name: "Mistral", label: "Mistral, opening a page for a user", purpose: "user", list: "https://mistral.ai/mistralai-user-ips.json" },
  { token: "DuckAssistBot", name: "DuckDuckGo", label: "DuckDuckGo answers", purpose: "user", list: "https://duckduckgo.com/duckassistbot.json" },
  { token: "GPTBot", name: "OpenAI training", label: "OpenAI training", purpose: "training", list: "https://openai.com/gptbot.json" },
  { token: "ClaudeBot", name: "Anthropic training", label: "Anthropic training", purpose: "training", list: "https://claude.com/crawling/bots.json" },
  { token: "CCBot", name: "Common Crawl", label: "Common Crawl", purpose: "training", list: "https://index.commoncrawl.org/ccbot.json" },
  { token: "Meta-ExternalAgent", name: "Meta training", label: "Meta training", purpose: "training" },
];
const NAMED = new RegExp(`(?:^|[^a-z0-9-])(${VISITORS.map(v => v.token).join("|")})(?![a-z0-9]|-(?!image|video|news))`, "i");
const BY_NAME = new Map(VISITORS.map(v => [v.token.toLowerCase(), v]));

export interface Visit { token: string; /** Public addresses on the line, nearest first. */ addresses: string[];
  /** The nearest address was a private one, so the rest are only what a proxy reported. */ proxied: boolean; status: number | null; path: string | null; at: string | null }
const V4 = /^((?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d))(?::\d+)?$/;
/** Full form, or shortened once with "::". Times such as 13:55:36 are neither. */
function v6(text: string): boolean {
  const groups = text.split(":"), short = text.split("::").length - 1;
  return groups.length >= 3 && groups.length <= 9 && groups.every(g => /^[0-9a-f]{0,4}$/i.test(g)) && (short === 1 ? !text.includes(":::") : short === 0 && groups.length === 8 && groups.every(Boolean));
}
const addressesIn = (line: string) => line.split(/[^0-9a-f:.]+/i).flatMap(part => { const four = part.match(V4)?.[1]; return four ? [four] : part.includes(":") && v6(part) ? [part.toLowerCase()] : []; });
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.|^(::1|f[cde])/i;
const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";

function timeOf(line: string): string | null {
  const web = line.match(/(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}:\d{2}:\d{2})(?: ([+-]\d{2})(\d{2}))?/);
  const month = web ? MONTHS.indexOf(web[2]) / 3 + 1 : 0;
  const text = web && Number.isInteger(month) && month > 0 ? `${web[3]}-${String(month).padStart(2, "0")}-${web[1]}T${web[4]}${web[5] ? `${web[5]}:${web[6]}` : "Z"}`
    : line.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/)?.[0].replace(" ", "T").replace(/(\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/, "$1Z");
  const time = text ? Date.parse(text) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
/** One log line, in the common web server format or as JSON. Null when it isn't a visit under a crawler's name. */
export function readLine(raw: string): Visit | null {
  const line = raw.length > 8000 ? raw.slice(0, 8000) : raw;
  if (!NAMED.test(line)) return null;
  // Our own access tests carry crawlers' names too, and they aren't visits from those crawlers.
  if (/LLMScoreBot/i.test(line)) return null;
  const request = line.match(/"(?:GET|HEAD|POST|PUT|OPTIONS) ([^\s"]+)[^"]*"\s+(\d{3})?/);
  // A page can have a crawler's name in its address, so the address isn't searched for one.
  const agent = line.match(/"[^"]*(?:user[-_ ]?agent|"ua)[^"]*"\s*:\s*(?:\[\s*)?"([^"]*)"/i)?.[1] ?? (request ? line.replace(request[0], " ") : line);
  const name = agent.match(NAMED)?.[1];
  if (!name) return null;
  const field = (names: string) => line.match(new RegExp(`"(?:${names})"\\s*:\\s*"?([^",}\\s]+)`, "i"))?.[1];
  // IIS ends each line with the status, two codes and a time, and also has a port that looks like a status.
  const status = Number(request?.[2] ?? field("status|statusCode|status_code|responseStatusCode|EdgeResponseStatus|sc-status") ?? line.match(/\s([1-5]\d{2})(?:\s\d+){2,5}\s*$/)?.[1]);
  const path = request?.[1] ?? field("path|requestPath|request_path|ClientRequestURI|ClientRequestPath|uri|url|cs-uri-stem") ?? null;
  const addresses = [...new Set(addressesIn(line))];
  return { token: BY_NAME.get(name.toLowerCase())!.token, proxied: !!addresses.length && PRIVATE.test(addresses[0]), addresses: addresses.filter(a => !PRIVATE.test(a)).slice(0, 4),
    status: status >= 100 && status <= 599 ? status : null, path: path ? path.split("?")[0].slice(0, 200) : null, at: timeOf(line) };
}

/** listed: in the company's list. unlisted: not in it. unknown: there is no list, or it couldn't be read. */
export type AddressAnswer = "listed" | "unlisted" | "unknown";
export const addressKey = (token: string, address: string) => `${token} ${address}`;
export interface VisitorSummary {
  token: string; name: string; label: string; purpose: CrawlerPurpose; requests: number;
  /** Came from an address the company lists. */ real: number;
  /** The company's address is on the line, but only as reported by a proxy. */ viaProxy: number;
  notListed: number; unproven: number;
  /** What the real ones, proxied included, got back. */ got: { page: number; refused: number; missing: number; failed: number; other: number };
  refusedPages: string[]; lastReal: string | null;
}
export interface VisitReport { headline: string; findings: { status: "blocked" | "fix" | "good" | "unknown"; text: string }[]; visitors: VisitorSummary[]; absent: string[]; lines: number }

const outcome = (s: number | null) => s === null ? "other" : (s >= 200 && s < 300) || s === 304 ? "page" : [401, 402, 403, 406, 429, 451].includes(s) ? "refused" : s === 404 || s === 410 ? "missing" : s >= 500 ? "failed" : "other";
const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export function summariseVisits(visits: Visit[], answers: Record<string, AddressAnswer>, lines: number): VisitReport {
  const groups = new Map<string, VisitorSummary>();
  for (const visit of visits) {
    const who = BY_NAME.get(visit.token.toLowerCase())!;
    const g = groups.get(who.token) ?? { token: who.token, name: who.name, label: who.label, purpose: who.purpose, requests: 0, real: 0, viaProxy: 0, notListed: 0, unproven: 0, got: { page: 0, refused: 0, missing: 0, failed: 0, other: 0 }, refusedPages: [], lastReal: null };
    groups.set(who.token, g);
    g.requests++;
    const [near, ...far] = visit.addresses.map(a => answers[addressKey(who.token, a)] ?? "unknown");
    const kind = near === "listed" && !visit.proxied ? "real" : near === "listed" || far.includes("listed") ? "viaProxy" : !near || near === "unknown" || far.includes("unknown") ? "unproven" : "notListed";
    g[kind]++;
    if (kind !== "real" && kind !== "viaProxy") continue;
    const got = outcome(visit.status);
    g.got[got]++;
    if (got === "refused" && visit.path && !g.refusedPages.includes(visit.path) && g.refusedPages.length < 10) g.refusedPages.push(visit.path);
    if (visit.at && (!g.lastReal || visit.at > g.lastReal)) g.lastReal = visit.at;
  }
  const order: CrawlerPurpose[] = ["search", "user", "training"];
  const visitors = [...groups.values()].sort((a, b) => order.indexOf(a.purpose) - order.indexOf(b.purpose) || b.requests - a.requests);
  const proven = (v: VisitorSummary) => v.real + v.viaProxy;
  const wanted = visitors.filter(v => v.purpose !== "training" && proven(v));
  const refused = wanted.filter(v => v.got.refused), failed = wanted.filter(v => v.got.failed);
  const pretending = visitors.reduce((n, v) => n + v.notListed, 0);
  const absent = VISITORS.filter(v => v.purpose === "search" && v.token !== "Applebot" && !groups.has(v.token)).map(v => v.name.replace(" search", ""));
  const findings: VisitReport["findings"] = [
    ...refused.map(v => ({ status: "blocked" as const, text: `${v.name} really came, and your server refused ${v.got.refused} of ${proven(v)} ${proven(v) === 1 ? "request" : "requests"}. Look for a firewall or hosting rule that blocks bots.` })),
    ...failed.map(v => ({ status: "fix" as const, text: `${v.name} got a server error on ${v.got.failed} of ${proven(v)} ${proven(v) === 1 ? "request" : "requests"}.` })),
    ...(wanted.length && !refused.length && !failed.length ? [{ status: "good" as const, text: `${list(wanted.map(v => v.name))} really came, and your server answered.` }] : []),
    ...(pretending ? [{ status: "unknown" as const, text: `${count(pretending, "request")} used a crawler's name from an address its company doesn't list. ${pretending === 1 ? "It was" : "They were"} probably something else.` }] : []),
    ...(visitors.some(v => v.unproven) ? [{ status: "unknown" as const, text: `${count(visitors.reduce((n, v) => n + v.unproven, 0), "request")} couldn't be checked, because the line has no visitor address or the company's list wasn't available.` }] : []),
    ...(visitors.length && absent.length ? [{ status: "unknown" as const, text: `This log has no AI search crawlers from ${list(absent)}. A longer log may have some.` }] : []),
  ];
  const headline = !visitors.length ? "No AI crawler names in this log"
    : refused.length ? `Your server is turning away ${list(refused.map(v => v.name))}`
    : wanted.length ? `${list(wanted.map(v => v.name))} really visited`
    : visitors.some(proven) ? "Only AI training crawlers really visited"
    : pretending ? "Nobody using an AI crawler's name could be proved real" : "We found AI crawler names but couldn't check them";
  return { headline, findings, visitors, absent, lines };
}
