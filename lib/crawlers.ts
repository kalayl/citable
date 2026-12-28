/**
 * AI crawlers grouped by what they do, and a robots.txt reader that follows RFC 9309:
 * the most specific user-agent group applies, the longest matching path wins, and Allow wins a tie.
 */
export type CrawlerPurpose = "search" | "user" | "training";
export type CrawlerAccess = "allowed" | "partial" | "blocked" | "unknown";
export interface Crawler { token: string; label: string; purpose: CrawlerPurpose; mayIgnoreRobots?: true }
export interface CrawlerResult extends Crawler { access: CrawlerAccess; blockedUrls: string[] }

/** Names checked against each company's crawler documentation, December 2026. */
export const CRAWLERS: readonly Crawler[] = [
  { token: "OAI-SearchBot", label: "ChatGPT search", purpose: "search" },
  { token: "Claude-SearchBot", label: "Claude search", purpose: "search" },
  { token: "PerplexityBot", label: "Perplexity", purpose: "search" },
  { token: "Googlebot", label: "Google Search and AI Overviews", purpose: "search" },
  { token: "Bingbot", label: "Bing and Copilot", purpose: "search" },
  { token: "ChatGPT-User", label: "ChatGPT, opening a page for a user", purpose: "user", mayIgnoreRobots: true },
  { token: "Claude-User", label: "Claude, opening a page for a user", purpose: "user" },
  { token: "Perplexity-User", label: "Perplexity, opening a page for a user", purpose: "user", mayIgnoreRobots: true },
  { token: "GPTBot", label: "OpenAI training", purpose: "training" },
  { token: "ClaudeBot", label: "Anthropic training", purpose: "training" },
  { token: "Google-Extended", label: "Google Gemini training", purpose: "training" },
  { token: "Applebot-Extended", label: "Apple training", purpose: "training" },
  { token: "Meta-ExternalAgent", label: "Meta training", purpose: "training" },
  { token: "CCBot", label: "Common Crawl", purpose: "training" },
];

interface Rule { allow: boolean; path: string }
interface Group { agents: string[]; rules: Rule[] }

export function parseRobots(text: string): Group[] {
  const groups: Group[] = [];
  let group: Group | null = null;
  let readingAgents = false;
  for (const raw of text.slice(0, 512_000).split(/\r\n|\r|\n/)) {
    const line = raw.replace(/^\uFEFF/, "").replace(/#.*$/, "").trim();
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const field = match[1].toLowerCase(), value = match[2].trim();
    if (field === "user-agent") {
      if (!group || !readingAgents) groups.push(group = { agents: [], rules: [] });
      // Only the product name counts, so "GPTBot/1.4" means GPTBot.
      group.agents.push(value === "*" ? "*" : (value.match(/^[a-z_-]+/i)?.[0] ?? "").toLowerCase());
      readingAgents = true;
    } else if (field === "allow" || field === "disallow") {
      readingAgents = false;
      // An empty Disallow blocks nothing. Rules before any user-agent line belong to nobody.
      if (group && value) group.rules.push({ allow: field === "allow", path: value });
    }
  }
  return groups;
}

/** Rules for one crawler: every group that names it, or the "*" groups when none does. */
export function rulesFor(groups: Group[], token: string): Rule[] {
  const named = groups.filter(g => g.agents.includes(token.toLowerCase()));
  return (named.length ? named : groups.filter(g => g.agents.includes("*"))).flatMap(g => g.rules);
}

/** Linear-time match with "*" and a final "$"; robots.txt is untrusted, so it never becomes a regular expression. */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    const last = i === parts.length - 1;
    if (last && anchored) return path.length - parts[i].length >= at && path.endsWith(parts[i]);
    const found = path.indexOf(parts[i], at);
    if (found < 0) return false;
    at = found + parts[i].length;
  }
  return !anchored || at === path.length;
}

export function pathAllowed(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}

/** `text` is null when robots.txt could not be read. An absent file is "", which allows everything. */
export function crawlerAccess(text: string | null, urls: string[]): CrawlerResult[] {
  const groups = text === null ? [] : parseRobots(text);
  return CRAWLERS.map(crawler => {
    if (text === null) return { ...crawler, access: "unknown", blockedUrls: [] };
    const rules = rulesFor(groups, crawler.token);
    const blockedUrls = urls.filter(url => { const u = new URL(url); return !pathAllowed(rules, u.pathname + u.search); });
    const access: CrawlerAccess = !blockedUrls.length ? "allowed" : blockedUrls.length === urls.length ? "blocked" : "partial";
    return { ...crawler, access, blockedUrls };
  });
}

/**
 * Lines that let the named crawlers in. A named group replaces the "*" group for that crawler,
 * so any narrower restrictions it had (such as /admin) are carried over.
 */
export function allowLines(text: string, tokens: string[], urls: string[]): string {
  const groups = parseRobots(text);
  return tokens.map(token => {
    const keep = rulesFor(groups, token).filter(rule => !rule.allow && /^\/[\x21-\x7e]*$/.test(rule.path) &&
      !urls.some(url => { const u = new URL(url); return matches(rule.path, u.pathname + u.search); }));
    return [`User-agent: ${token}`, "Allow: /", ...[...new Set(keep.map(r => r.path))].slice(0, 20).map(path => `Disallow: ${path}`)].join("\n");
  }).join("\n\n");
}

/** Only a rule written for our own crawler counts. A "*" rule is something we report on, so it can't also stop the report. */
export function asksUsToStayOut(text: string | null, path: string): boolean {
  if (!text) return false;
  const ours = parseRobots(text).filter(g => g.agents.includes("llmscorebot"));
  return ours.length > 0 && !pathAllowed(ours.flatMap(g => g.rules), path);
}
