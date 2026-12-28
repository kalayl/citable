/** What changed on a site between two checks, in plain words. Safe to load in the browser. */
import { count, refusedByServer, type Report, type VerdictStatus } from "./report";

/** The part of a check that is kept so the next one can be compared with it. */
export interface Snapshot { status: VerdictStatus; headline: string; blocked: string[]; fixes: { id: string; title: string }[]; pages: string[]; /** Faults that went away earlier, so their return can be called out. */ resolved: string[] }
export interface Change { id: string; kind: "worse" | "better"; text: string; /** Worth an email: AI search is shut out, a page has gone, or a fix came undone. */ urgent: boolean; pages: string[] }

const NAMES: Record<string, string> = { "OAI-SearchBot": "ChatGPT search", "Claude-SearchBot": "Claude search", PerplexityBot: "Perplexity", Googlebot: "Google", Bingbot: "Bing", "ChatGPT-User": "ChatGPT users", "Claude-User": "Claude users", "Perplexity-User": "Perplexity users" };
const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const SHUTS_OUT = new Set(["search-crawlers-blocked", "search-crawlers-partly-blocked", "noindex", "noindex-header", "server-refuses", "sign-in-wall", "needs-javascript"]);

export function snapshot({ verdict }: Report, before?: Snapshot | null): Snapshot {
  const fixes = verdict.fixes.map(({ id, title }) => ({ id, title })), now = new Set(fixes.map(f => f.id));
  const gone = (before?.fixes ?? []).map(f => f.id).filter(id => !now.has(id));
  return { status: verdict.status, headline: verdict.headline, fixes, pages: verdict.pagesRead.slice(0, 10),
    blocked: [...verdict.crawlers.filter(c => c.purpose !== "training" && c.access === "blocked").map(c => c.token), ...refusedByServer(verdict.server).map(n => `server:${n.token}`)],
    resolved: [...new Set([...(before?.resolved ?? []), ...gone])].filter(id => !now.has(id)).slice(-30) };
}

/** `missing` holds pages read last time that now return "not found". */
export function changes(before: Snapshot, after: Snapshot, missing: string[] = []): Change[] {
  const out: Change[] = [];
  const add = (id: string, kind: Change["kind"], text: string, urgent = false, pages: string[] = []) => out.push({ id, kind, text, urgent, pages });
  const split = (tokens: string[], server: boolean) => tokens.filter(t => t.startsWith("server:") === server).map(t => t.replace("server:", "")).map(t => NAMES[t] ?? t);
  const shut = after.blocked.filter(t => !before.blocked.includes(t)), opened = before.blocked.filter(t => !after.blocked.includes(t));
  // The server test skips a name that robots.txt already keeps out, so its silence then isn't good news.
  const reopened = opened.filter(t => !t.startsWith("server:") || !after.blocked.includes(t.slice(7)));
  if (split(shut, false).length) add("blocked", "worse", `robots.txt now turns away ${list(split(shut, false))}`, true);
  if (split(shut, true).length) add("refused", "worse", `The server now turns away visitors named after ${list(split(shut, true))}`, true);
  if (split(reopened, false).length) add("unblocked", "better", `robots.txt lets ${list(split(reopened, false))} in again`);
  if (split(reopened, true).length) add("answered", "better", `The server answers visitors named after ${list(split(reopened, true))} again`);
  const told = new Set(["search-crawlers-blocked", "server-refuses"]);
  const had = new Set(before.fixes.map(f => f.id)), has = new Set(after.fixes.map(f => f.id));
  for (const fix of after.fixes) if (!had.has(fix.id) && !told.has(fix.id)) {
    const undone = before.resolved.includes(fix.id);
    add(fix.id, "worse", undone ? `This is back: ${fix.title}` : fix.title, undone || SHUTS_OUT.has(fix.id));
  }
  if (missing.length) add("pages-gone", "worse", `${count(missing.length, "page has", "pages have")} gone`, true, missing);
  for (const fix of before.fixes) if (!has.has(fix.id) && !told.has(fix.id)) add(`fixed:${fix.id}`, "better", `Fixed: ${fix.title}`);
  return out;
}
