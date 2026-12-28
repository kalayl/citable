/** Finds the files in a repository that cause a finding, and prepares the change. */
import { crawlerAccess } from "./crawlers";
import type { Report } from "./report";
import { allowListing, openRobots, ownAddress, pruneSitemap } from "./repair";

export interface Change { path: string; id: string; title: string; why: string; before: string; after: string; /** Offered but not ticked, because it may be deliberate. */ ask: boolean }
export interface Plan { changes: Change[]; /** Findings we can't prepare, and where to look. */ left: { title: string; detail: string }[] }
export interface Files { list: string[]; read: (path: string) => Promise<string | null> }

const SKIP = /(^|\/)(node_modules|dist|build|out|vendor|coverage|\.next|\.git|test|tests|__tests__|fixtures?|examples?)\//i;
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
const plain = (path: string) => path.split("/").length;

export function pageFiles(list: string[], url: string): string[] {
  const path = decodeURIComponent(new URL(url).pathname).replace(/^\/+|\/+$/g, "").replace(/\.html?$/i, "");
  const wanted = path ? [`${path}.html`, `${path}/index.html`, `${path}.htm`] : ["index.html", "index.htm"];
  const found = list.filter(f => !SKIP.test(f) && wanted.some(w => f === w || new RegExp(`^([\\w.-]+/){0,3}(public|static|docs|site|www|web|src|html|htdocs)/$`).test(f.slice(0, -w.length)) && f.endsWith(w)));
  return found;
}
export async function makePlan(report: Report, liveRobots: string | null, files: Files): Promise<Plan> {
  const changes: Change[] = [], left: Plan["left"] = [], list = files.list.filter(f => !SKIP.test(f));
  const made = (name: string) => list.find(f => new RegExp(`(^|/)${name}\\.(xml|txt)?\\.?(ts|js|mjs|tsx|jsx|erb|liquid|njk|php|py)$`, "i").test(f));
  for (const fix of report.verdict.fixes) {
    const pass = (detail: string) => { left.push({ title: fix.title, detail }); };
    if (fix.id === "search-crawlers-blocked") {
      const paths = list.filter(f => /(^|\/)robots\.txt$/i.test(f)).sort((a, b) => plain(a) - plain(b)).slice(0, 6), urls = report.verdict.pagesRead;
      const read = (await Promise.all(paths.map(async path => ({ path, text: await files.read(path) })))).filter((f): f is { path: string; text: string } => f.text !== null);
      const file = read.find(f => liveRobots !== null && same(f.text, liveRobots)) ?? (read.length === 1 ? read[0] : null);
      if (!file) { const source = made("robots"); pass(source ? `robots.txt is made by ${source}. Change the rules there.` : read.length ? "There are several robots.txt files here, and none matches the live one." : "There's no robots.txt in this repository, so your host or CDN adds it. Look in its bot or crawler settings."); continue; }
      const after = openRobots(file.text, urls);
      if (after) changes.push({ path: file.path, id: fix.id, title: fix.title, why: "Lets the AI search crawlers in. Rules for training crawlers and everyone else stay as they are.", before: file.text, after, ask: false });
      else pass(crawlerAccess(file.text, urls).some(c => c.purpose === "search" && c.access === "blocked") ? `We couldn't change ${file.path} safely. Use the lines in the report.` : `${file.path} already lets them in, but the live file doesn't. Your host or CDN is changing it, or this version isn't live yet.`);
    } else if (fix.id === "sitemap-dead-links") {
      const paths = list.filter(f => /(^|\/)sitemap[\w-]*\.xml$/i.test(f)).slice(0, 10); let done = false;
      for (const path of paths) { const text = await files.read(path), after = text && pruneSitemap(text, fix.pages); if (after) { changes.push({ path, id: fix.id, title: fix.title, why: "Takes out pages that don't exist.", before: text, after, ask: false }); done = true; } }
      if (!done) { const source = made("sitemap"); pass(source ? `The sitemap is made by ${source}. Leave these pages out there.` : "The sitemap isn't a file in this repository. Whatever makes it still lists these pages."); }
    } else if (fix.id === "noindex" || fix.id === "canonical-home") {
      const missed: string[] = [];
      for (const url of fix.pages) {
        const [path, ...others] = pageFiles(list, url), earlier = changes.find(c => c.path === path), text = path && !others.length ? earlier?.after ?? await files.read(path) : null;
        const after = text && (fix.id === "noindex" ? allowListing(text) : ownAddress(text, url));
        if (!after) { missed.push(new URL(url).pathname); continue; }
        if (earlier) { earlier.after = after; earlier.why += ` ${fix.id === "noindex" ? "Lets search engines list the page." : "Gives the page its own address."}`; earlier.ask ||= fix.id === "noindex"; }
        else changes.push({ path, id: fix.id, title: fix.title, why: fix.id === "noindex" ? "Lets search engines list this page. Leave it out if the page is meant to be hidden." : "Gives the page its own address instead of the homepage's.", before: text, after, ask: fix.id === "noindex" });
      }
      if (missed.length) pass(`We couldn't find a plain HTML file for ${missed.slice(0, 5).join(", ")}. Look for the setting in your page template or framework.`);
    } else pass(fix.detail);
  }
  return { changes, left };
}

/** The lines that differ, with a little around them. Common starts and ends are skipped, which is all these small edits need. */
export function difference(before: string, after: string): { kind: "same" | "out" | "in"; text: string }[] {
  const a = before.split(/\r?\n/), b = after.split(/\r?\n/); let top = 0, end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const mid = (x: string[]) => x.slice(top, x.length - end), old = new Set(mid(a)), fresh = new Set(mid(b));
  const rows: { kind: "same" | "out" | "in"; text: string }[] = a.slice(Math.max(0, top - 2), top).map(text => ({ kind: "same", text }));
  const x = mid(a), y = mid(b); let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { rows.push({ kind: "same", text: x[i++] }); j++; }
    else if (i < x.length && (!fresh.has(x[i]) || j >= y.length || old.has(y[j]))) rows.push({ kind: "out", text: x[i++] });
    else rows.push({ kind: "in", text: y[j++] });
  }
  return [...rows, ...a.slice(a.length - end, a.length - end + 2).map(text => ({ kind: "same" as const, text }))].map(r => ({ ...r, text: r.text.slice(0, 300) })).slice(0, 200);
}
