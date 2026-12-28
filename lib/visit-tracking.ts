/**
 * Visits sent to us as they happen, by a host, a Cloudflare Worker or a server's own schedule.
 * Only visits under an AI crawler's name are looked at, and only daily counts are kept: no visitor addresses.
 */
import { checkAddresses } from "./address-lists";
import type { Change } from "./watch-changes";
import { query } from "./store";
import { newId } from "./watch-token";
import { addressKey, readLine, summariseVisits, VISITORS, type AddressAnswer, type Visit } from "./visits";

export const MAX_BYTES = 4_400_000;
const MAX_VISITS = 20_000, KEEP_DAYS = 90, SHOW_DAYS = 30;
const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
type Sent = Record<string, any>;

/** One entry from a Vercel log drain. A page view can produce several log lines, all with the same request id. */
function fromVercel(entry: Sent): Visit | null {
  const p = entry.proxy; if (!p) return null;
  return readLine(JSON.stringify({ userAgent: Array.isArray(p.userAgent) ? p.userAgent.join(" ") : String(p.userAgent ?? ""), ip: String(p.clientIp ?? ""), status: Number(p.statusCode ?? entry.statusCode) || undefined, path: String(p.path ?? ""),
    at: new Date(Number(p.timestamp ?? entry.timestamp) || Date.now()).toISOString() }));
}
/** Reads a JSON list, one JSON object per line, or ordinary server log lines. Visits to other sites, such as private previews, are left out. */
export function readSent(text: string, domain: string): Visit[] {
  let entries: unknown[] | null = null;
  if (/^\s*\[/.test(text)) { try { const all = JSON.parse(text); entries = Array.isArray(all) ? all : null; } catch { /* A log line can start with a bracket too. */ } }
  const visits: Visit[] = [], requests = new Set<string>();
  for (const item of entries ?? text.split(/\r?\n/)) {
    if (visits.length >= MAX_VISITS) break;
    let entry: Sent | null = item && typeof item === "object" ? item as Sent : null;
    if (!entry && typeof item === "string" && /^\s*\{/.test(item)) { try { entry = JSON.parse(item); } catch { /* Not JSON after all. */ } }
    const host = entry?.proxy?.host ?? entry?.host;
    if (typeof host === "string" && bare(host) !== bare(domain)) continue;
    const visit = entry?.proxy ? fromVercel(entry) : typeof item === "string" && !entry ? readLine(item) : entry && Object.keys(entry).some(k => /^user[-_ ]?agent$|^ua$|useragent/i.test(k)) ? readLine(JSON.stringify(entry)) : null;
    if (!visit) continue;
    const id = entry?.proxy && typeof entry.requestId === "string" ? entry.requestId : null;
    if (id) { if (requests.has(id)) continue; requests.add(id); }
    visits.push(visit);
  }
  return visits;
}

export type Check = (items: { token: string; address: string }[]) => Promise<Record<string, AddressAnswer>>;
const today = () => new Date().toISOString().slice(0, 10);
/** Old logs can be sent too, but nothing from the future and nothing older than we keep. */
const dayOf = (at: string | null) => { const day = at?.slice(0, 10) ?? today(), oldest = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10); return day > today() ? today() : day < oldest ? null : day; };
const heard = new Map<string, number>();

/** Returns how many crawler visits were counted, or null when the site isn't watched any more. */
export async function receive(id: string, text: string, check: Check = checkAddresses): Promise<number | null> {
  // Hosts send every visit, and few are from AI, so most deliveries should cost next to nothing.
  const quiet = Date.now() - (heard.get(id) ?? 0) < 3600_000;
  const named = VISITORS.some(v => text.includes(v.token)) || /bot|user\b/i.test(text) && VISITORS.some(v => text.toLowerCase().includes(v.token.toLowerCase()));
  if (quiet && !named) return 0;
  const [watch] = await query("UPDATE watches SET visits_at = now() WHERE id = $1 RETURNING domain", [id]);
  if (!watch) return null;
  heard.set(id, Date.now()); if (heard.size > 5000) heard.clear();
  const visits = named ? readSent(text, watch.domain) : [];
  if (!visits.length) return 0;
  const wanted = new Map(visits.flatMap(v => v.addresses.map(a => [addressKey(v.token, a), { token: v.token, address: a }] as const)));
  const answers = wanted.size ? await check([...wanted.values()].slice(0, MAX_VISITS)) : {};
  const days = Map.groupBy(visits.map(v => ({ v, day: dayOf(v.at) })).filter((x): x is { v: Visit; day: string } => !!x.day), x => x.day);
  for (const [day, list] of days) for (const s of summariseVisits(list.map(x => x.v), answers, 0).visitors) {
    const refused = JSON.stringify(s.refusedPages.map(p => p.replace(/[^\x21-\x7e]/g, "").slice(0, 200)));
    await query(`INSERT INTO ai_visits AS a (watch_id, day, token, real, refused, failed, other_name, unproven, refused_pages) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
      ON CONFLICT (watch_id, day, token) DO UPDATE SET real = a.real + excluded.real, refused = a.refused + excluded.refused, failed = a.failed + excluded.failed, other_name = a.other_name + excluded.other_name, unproven = a.unproven + excluded.unproven,
      refused_pages = CASE WHEN jsonb_array_length(a.refused_pages) >= 10 THEN a.refused_pages ELSE a.refused_pages || (SELECT coalesce(jsonb_agg(p), '[]'::jsonb) FROM jsonb_array_elements(excluded.refused_pages) p WHERE NOT a.refused_pages @> jsonb_build_array(p)) END`,
      [id, day, s.token, s.real + s.viaProxy, s.got.refused, s.got.failed, s.notListed, s.unproven, refused]);
  }
  await query("DELETE FROM ai_visits WHERE watch_id = $1 AND day < current_date - $2::integer", [id, KEEP_DAYS]);
  await tellIfRefused(id);
  return visits.length;
}

/** Real search crawlers being refused is the one thing no outside check can prove, so it is worth an alert. One a week at most for each crawler. */
async function tellIfRefused(id: string) {
  const rows = await query("SELECT token, real, refused, refused_pages FROM ai_visits WHERE watch_id = $1 AND day = $2 AND refused >= 3 AND refused * 2 >= real", [id, today()]);
  for (const row of rows) {
    const who = VISITORS.find(v => v.token === row.token);
    if (!who || who.purpose === "training") continue;
    const change: Change = { id: `real-refused-${who.token}`, kind: "worse", urgent: true, pages: [], text: `Your server refused the real ${who.name} ${row.refused} times today. Look for a firewall or hosting rule that blocks bots` };
    await query(`INSERT INTO watch_events(id, watch_id, changes, urgent) SELECT $1, $2, $3::jsonb, true
      WHERE NOT EXISTS (SELECT 1 FROM watch_events WHERE watch_id = $2 AND at > now() - interval '7 days' AND changes @> $4::jsonb)`, [newId(), id, JSON.stringify([change]), JSON.stringify([{ id: change.id }])]);
  }
}

export interface TrackedVisitor { token: string; name: string; label: string; purpose: string; real: number; refused: number; failed: number; otherName: number; unproven: number; refusedPages: string[]; last: string }
export interface Tracked { lastHeard: string | null; days: { day: string; real: number; refused: number }[]; visitors: TrackedVisitor[] }
export async function trackedVisits(id: string, lastHeard: string | null): Promise<Tracked> {
  const rows = lastHeard ? await query("SELECT to_char(day, 'YYYY-MM-DD') AS day, token, real, refused, failed, other_name, unproven, refused_pages FROM ai_visits WHERE watch_id = $1 AND day > current_date - $2::integer ORDER BY day", [id, SHOW_DAYS]) : [];
  const days = Array.from({ length: SHOW_DAYS }, (_, i) => new Date(Date.now() - (SHOW_DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10)).map(day => {
    const of = rows.filter(r => r.day === day); return { day, real: of.reduce((n, r) => n + Number(r.real), 0), refused: of.reduce((n, r) => n + Number(r.refused), 0) }; });
  const visitors = VISITORS.flatMap(v => {
    const of = rows.filter(r => r.token === v.token); if (!of.length) return [];
    const sum = (key: string) => of.reduce((n, r) => n + Number(r[key]), 0);
    return [{ token: v.token, name: v.name, label: v.label, purpose: v.purpose, real: sum("real"), refused: sum("refused"), failed: sum("failed"), otherName: sum("other_name"), unproven: sum("unproven"), refusedPages: [...new Set(of.flatMap(r => r.refused_pages as string[]))].slice(0, 10), last: of.at(-1)!.day }];
  });
  return { lastHeard, days, visitors };
}
