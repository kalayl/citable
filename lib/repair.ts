/**
 * Corrected copies of the files behind a finding. Every edit is mechanical and is checked before it is offered:
 * a robots.txt that doesn't do exactly what was meant is never shown.
 */
import { allowLines, crawlerAccess, parseRobots } from "./crawlers";

const agentOn = (line: string) => line.replace(/^\uFEFF/, "").replace(/#.*$/, "").match(/^\s*user-agent\s*:\s*(\S.*?)\s*$/i)?.[1] ?? null;
const nameOf = (agent: string) => agent === "*" ? "*" : (agent.match(/^[a-z_-]+/i)?.[0] ?? "").toLowerCase();
const ruleOn = (line: string) => /^\s*(allow|disallow|crawl-delay|noindex|content-signal)\s*:/i.test(line);

/** Lets the AI search crawlers in and changes nothing for anyone else. Null when there is nothing to change, or it can't be done safely. */
export function openRobots(text: string, urls: string[]): string | null {
  const before = crawlerAccess(text, urls), shut = before.filter(c => c.purpose === "search" && c.access === "blocked").map(c => c.token);
  if (!shut.length) return null;
  const eol = text.includes("\r\n") ? "\r\n" : "\n", lines = text.split(/\r\n|\r|\n/), drop = new Set<number>(), names = new Set(shut.map(t => t.toLowerCase()));
  for (let i = 0; i < lines.length;) {
    if (agentOn(lines[i]) === null) { i++; continue; }
    const agents: number[] = [], rules: number[] = [];
    for (; i < lines.length; i++) {
      const agent = agentOn(lines[i]);
      if (agent !== null) { if (rules.length) break; agents.push(i); } else if (ruleOn(lines[i])) rules.push(i);
    }
    const ours = agents.filter(n => names.has(nameOf(agentOn(lines[n])!)));
    ours.forEach(n => drop.add(n));
    // Rules shared with other crawlers stay for those crawlers.
    if (ours.length === agents.length) rules.forEach(n => drop.add(n));
  }
  const kept = lines.filter((_, i) => !drop.has(i)).join(eol).replace(/(\r?\n){3,}/g, eol + eol).trim();
  const groups = new Map<string, string[]>();
  for (const block of allowLines(text, shut, urls).split("\n\n")) { const [agent, ...rules] = block.split("\n"); const key = rules.join("\n"); groups.set(key, [...(groups.get(key) ?? []), agent]); }
  const added = [...groups].map(([rules, agents]) => [...agents, rules].join("\n")).join("\n\n").replace(/\n/g, eol);
  const out = `${kept}${kept ? eol + eol : ""}# Lets AI search read this site. Training crawlers are separate.${eol}${added}${eol}`;
  const after = crawlerAccess(out, urls);
  const right = after.every((c, i) => shut.includes(c.token) ? c.access === "allowed" : c.access === before[i].access);
  // Every other name in the file must keep its rules exactly.
  const rulesOf = (t: string) => JSON.stringify(parseRobots(t).flatMap(g => g.agents.filter(a => !names.has(a)).map(a => [a, g.rules])));
  return right && rulesOf(text) === rulesOf(out) ? out : null;
}

/** Takes pages that don't exist out of a sitemap. */
export function pruneSitemap(xml: string, dead: string[]): string | null {
  const gone = new Set(dead); let out = "", at = 0, cut = 0;
  for (let start = xml.indexOf("<url>"); start >= 0; start = xml.indexOf("<url>", at)) {
    const end = xml.indexOf("</url>", start); if (end < 0) break;
    const block = xml.slice(start, end + 6), loc = block.match(/<loc>\s*([^<\s]{1,2048})\s*<\/loc>/)?.[1]?.replace(/&amp;/g, "&");
    if (loc && gone.has(loc)) { out += xml.slice(at, start).replace(/[ \t]*$/, ""); at = end + 6; const rest = /^[ \t]*\r?\n/.exec(xml.slice(at, at + 200)); if (rest) at += rest[0].length; cut++; }
    else { out += xml.slice(at, end + 6); at = end + 6; }
  }
  return cut && xml.includes("<url>") && (out + xml.slice(at)).includes("<url>") ? out + xml.slice(at) : null;
}

const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s"'>]+)`, "i"));
const valueOf = (found: RegExpMatchArray | null) => found ? found[1].replace(/^["']|["']$/g, "") : "";
/** Lets search engines list a page again. Other settings on the same tag stay. */
export function allowListing(html: string): string | null {
  const out = html.replace(/[ \t]*<meta\b[^>]{0,600}>(?:[ \t]*\r?\n)?/gi, whole => {
    const tag = whole.trim(), content = attribute(tag, "content");
    if (!/^(robots|googlebot)$/i.test(valueOf(attribute(tag, "name"))) || !content) return whole;
    const left = valueOf(content).split(",").map(s => s.trim()).filter(s => s && !/^(noindex|none)$/i.test(s));
    if (left.length === valueOf(content).split(",").filter(s => s.trim()).length) return whole;
    return left.length ? whole.replace(content[0], ` content="${left.join(", ")}"`) : "";
  });
  return out === html ? null : out;
}
/** Points a page's canonical tag at the page itself. */
export function ownAddress(html: string, url: string): string | null {
  const u = new URL(url); let done = false;
  const out = html.replace(/<link\b[^>]{0,1200}>/gi, tag => {
    const href = attribute(tag, "href");
    if (done || !href || !valueOf(attribute(tag, "rel")).toLowerCase().split(/\s+/).includes("canonical")) return tag;
    done = true; return tag.replace(href[0], ` href="${u.origin}${u.pathname}"`);
  });
  return out === html ? null : out;
}
