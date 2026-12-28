/** Checks a visitor's address against the list its company publishes. Lists change often, so they are read live and kept for six hours. */
import { BlockList, isIP } from "node:net";
import { pinnedRequest } from "./http";
import { addressKey, VISITORS, type AddressAnswer } from "./visits";

const KEEP_MS = 6 * 3600_000, STALE_MS = 7 * 24 * 3600_000, RETRY_MS = 5 * 60_000;
type Held = { ranges: BlockList | null; readAt: number; triedAt: number };
const store = globalThis as unknown as { __addressLists?: Map<string, Held> };
const held = (store.__addressLists ||= new Map());

/** Null when the text isn't a list of addresses. Very wide ranges are ignored: a mistake there would call every visitor real. */
export function parseRanges(text: string): BlockList | null {
  const data = JSON.parse(text) as { prefixes?: { ipv4Prefix?: string; ipv6Prefix?: string }[] };
  const ranges = new BlockList();
  let added = 0;
  for (const p of Array.isArray(data?.prefixes) ? data.prefixes : []) {
    const [address, bits] = String(p?.ipv4Prefix ?? p?.ipv6Prefix ?? "").split("/");
    const kind = isIP(address);
    if (!kind) continue;
    const length = bits === undefined ? (kind === 4 ? 32 : 128) : Number(bits);
    if (!Number.isInteger(length) || length < (kind === 4 ? 8 : 16) || length > (kind === 4 ? 32 : 128)) continue;
    ranges.addSubnet(address, length, kind === 4 ? "ipv4" : "ipv6"); added++;
  }
  return added ? ranges : null;
}
export const inRanges = (address: string, ranges: BlockList) => { const kind = isIP(address); return kind > 0 && ranges.check(address, kind === 4 ? "ipv4" : "ipv6"); };
export type ReadList = (url: string) => Promise<string | null>;
const readList: ReadList = async url => {
  try { const res = await pinnedRequest(url, { timeoutMs: 6000, accept: "application/json" }); return res.status === 200 ? res.text : null; } catch { return null; }
};
async function rangesFor(url: string, read: ReadList): Promise<BlockList | null> {
  const now = Date.now(), entry = held.get(url);
  if (entry && (now - entry.readAt < KEEP_MS || now - entry.triedAt < RETRY_MS)) return now - entry.readAt < STALE_MS ? entry.ranges : null;
  let ranges: BlockList | null = null;
  try { ranges = parseRanges(await read(url) ?? ""); } catch { /* Not a list: treated as unread. */ }
  // The last good copy stands in for a while, so one failed read doesn't call every real visitor a fake.
  held.set(url, ranges ? { ranges, readAt: now, triedAt: now } : { ranges: entry?.ranges ?? null, readAt: entry?.readAt ?? 0, triedAt: now });
  const use = held.get(url)!;
  return use.ranges && now - use.readAt < STALE_MS ? use.ranges : null;
}
export async function checkAddresses(items: { token: string; address: string }[], read: ReadList = readList): Promise<Record<string, AddressAnswer>> {
  const urls = [...new Set(items.map(i => VISITORS.find(v => v.token === i.token)?.list).filter((u): u is string => !!u))];
  const lists = new Map(await Promise.all(urls.map(async url => [url, await rangesFor(url, read)] as const)));
  return Object.fromEntries(items.map(({ token, address }) => {
    const url = VISITORS.find(v => v.token === token)?.list, ranges = url ? lists.get(url) : null;
    return [addressKey(token, address), !ranges || !isIP(address) ? "unknown" : inRanges(address, ranges) ? "listed" : "unlisted"];
  }));
}
/** For tests. */
export const forgetLists = () => held.clear();
