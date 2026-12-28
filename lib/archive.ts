/**
 * What Common Crawl, a public archive used to train many AI models, holds from a site. It is evidence from a real
 * crawler that isn't ours, including the times a site turned it away. Its index asks for one request at a time.
 */
import { pinnedRequest } from "./http";

export interface ArchiveCrawl { id: string; name: string; pages: number; refused: number; other: number; /** The index stopped at our limit, so there are more. */ more: boolean; robots: number | null; lastSeen: string | null; examples: string[] }
export interface ArchiveRecord { crawls: ArchiveCrawl[]; /** Crawls we meant to look in but couldn't. */ unread: number }
type Read = (url: string) => Promise<{ status: number; text: string }>;
const LIMIT = 200, CRAWLS = 3, KEEP_MS = 24 * 3600_000, GAP_MS = 700;
const read: Read = url => pinnedRequest(url, { timeoutMs: 9000, accept: "application/json" });
interface Held { list?: { at: number; crawls: { id: string; name: string; api: string }[] }; sites: Map<string, { at: number; record: ArchiveRecord }>; queue: Promise<unknown> }
const store = globalThis as unknown as { __archive?: Held };
const held: Held = (store.__archive ||= { sites: new Map(), queue: Promise.resolve() });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function readCrawl(id: string, name: string, text: string): ArchiveCrawl {
  const rows = text.split("\n").filter(Boolean).flatMap(line => { try { return [JSON.parse(line) as { url?: string; status?: string; timestamp?: string }]; } catch { return []; } });
  const isRobots = (url = "") => /^https?:\/\/[^/]+\/robots\.txt$/i.test(url);
  const pages = rows.filter(r => !isRobots(r.url)), ok = pages.filter(r => r.status === "200"), refused = pages.filter(r => /^(401|402|403|406|429|451)$/.test(r.status ?? ""));
  const stamp = rows.map(r => r.timestamp ?? "").filter(t => /^\d{14}$/.test(t)).sort().at(-1);
  const robots = rows.filter(r => isRobots(r.url)).map(r => Number(r.status)).filter(Boolean).at(-1) ?? null;
  return { id, name, pages: new Set(ok.map(r => r.url)).size, refused: refused.length, other: pages.length - ok.length - refused.length, more: rows.length >= LIMIT, robots,
    lastSeen: stamp ? `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}` : null, examples: [...new Set(ok.map(r => r.url!))].slice(0, 5) };
}
async function look(domain: string, get: Read, gap: number): Promise<ArchiveRecord | null> {
  const known = held.sites.get(domain);
  if (known && Date.now() - known.at < KEEP_MS) return known.record;
  try {
    if (!held.list || Date.now() - held.list.at > KEEP_MS) {
      const res = await get("https://index.commoncrawl.org/collinfo.json");
      if (res.status !== 200) return null;
      const all = JSON.parse(res.text) as { id: string; name: string; "cdx-api": string }[];
      held.list = { at: Date.now(), crawls: all.filter(c => /^https:\/\/index\.commoncrawl\.org\//.test(c["cdx-api"])).slice(0, CRAWLS).map(c => ({ id: c.id, name: c.name, api: c["cdx-api"] })) };
    }
  } catch { return null; }
  const crawls: ArchiveCrawl[] = []; let unread = 0;
  for (const crawl of held.list.crawls) {
    await wait(gap);
    try {
      const res = await get(`${crawl.api}?url=${encodeURIComponent(domain.replace(/^www\./, ""))}%2F*&output=json&fl=url,status,timestamp&limit=${LIMIT}`);
      // The index answers 404 when it holds nothing for a site.
      if (res.status === 200 || (res.status === 404 && /no captures/i.test(res.text))) crawls.push(readCrawl(crawl.id, crawl.name, res.status === 200 ? res.text : ""));
      else { unread++; if (res.status === 403 || res.status === 503) break; }
    } catch { unread++; }
  }
  unread = held.list.crawls.length - crawls.length;
  if (!crawls.length) return null;
  const record = { crawls, unread };
  if (!unread) { if (held.sites.size >= 500) held.sites.delete(held.sites.keys().next().value!); held.sites.set(domain, { at: Date.now(), record }); }
  return record;
}
/** Null when the archive couldn't be read. */
export function archiveRecord(domain: string, get: Read = read, gap = GAP_MS): Promise<ArchiveRecord | null> {
  const turn = held.queue.then(() => look(domain, get, gap));
  held.queue = turn.catch(() => {});
  return turn;
}
export const forgetArchive = () => { held.list = undefined; held.sites.clear(); };
