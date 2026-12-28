import type { CrawlerAccess, CrawlerResult } from "@/lib/crawlers";
import { refusedByServer, type ServerAccess, type Verdict, type VerdictStatus } from "@/lib/report";

const NAMES: Record<string, string> = { "OAI-SearchBot": "ChatGPT", "Claude-SearchBot": "Claude", PerplexityBot: "Perplexity", Googlebot: "Google", Bingbot: "Bing" };
export const SEARCHERS = Object.entries(NAMES).map(([token, name]) => ({ token, name }));
const SAID: Record<CrawlerAccess, string> = { allowed: "can get in", partial: "is kept out of some pages", blocked: "is blocked", unknown: "couldn't be checked" };
const MARK: Record<CrawlerAccess, string> = { allowed: "M-4 .5L-1.2 3.4L4.2-3.2", partial: "M0-4.600V.8M0 4.400V4.5", blocked: "M-3.4-3.400L3.4 3.400M3.4-3.400L-3.4 3.4", unknown: "M-4 0H4" };
const ROW = 44;

export type MapRow = { token: string; name: string; access: CrawlerAccess; /** Said in place of the robots.txt answer, when the server decided otherwise. */ said?: string };
export function rowsFrom(crawlers: CrawlerResult[], server?: ServerAccess): MapRow[] {
  const refused = new Set(refusedByServer(server).map(n => n.token));
  return crawlers.filter(c => c.purpose === "search").map(c => ({ token: c.token, name: NAMES[c.token] ?? c.label, ...(c.access === "allowed" && refused.has(c.token) ? { access: "partial" as const, said: "may be turned away by the server" } : { access: c.access }) }));
}
export const statusOf = (verdict: Verdict, id: "read" | "clear") => verdict.questions.find(q => q.id === id)?.status ?? "unknown";

/** AI search on the left, robots.txt in the middle, the site on the right. A line only arrives if that crawler may read the site. */
export default function AccessMap({ rows, read = "good", clear = "good", checking, onToggle }: { rows: MapRow[]; read?: VerdictStatus; clear?: VerdictStatus; checking?: boolean; onToggle?: (token: string) => void }) {
  const height = rows.length * ROW, middle = height / 2;
  const reached = checking || rows.some(r => r.access !== "blocked");
  return <div className={`map${checking ? " map-checking" : ""}`}>
    <p className="map-head" aria-hidden="true"><span>AI search</span><span>{rows.some(r => r.said) ? "Way in" : "robots.txt"}</span><span>Pages</span></p>
    <ul className="map-names">{rows.map(r => <li key={r.token}>{r.name}{!checking && <span className="sr-only"> {r.said ?? SAID[r.access]}</span>}</li>)}</ul>
    <div className="map-track" style={{ blockSize: height }}>
      <svg className="map-lines" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" fill="none" aria-hidden="true">
        {rows.map((r, i) => {
          const y = ROW * (i + 0.5), end = middle + (i - (rows.length - 1) / 2) * 11;
          return <g key={r.token} className={`map-line map-${r.access}`}><path d={`M0 ${y}H50`} />{r.access !== "blocked" && <path className="map-after" d={`M50 ${y}C76 ${y} 72 ${end} 100 ${end}`} />}</g>;
        })}
      </svg>
      <span className="map-gate" aria-hidden="true" />
      {rows.map((r, i) => {
        const mark = <svg viewBox="-10 -10 20 20" aria-hidden="true"><circle r="10" /><path d={MARK[r.access]} /></svg>;
        const at = { insetBlockStart: ROW * (i + 0.5) };
        return onToggle
          ? <button key={r.token} type="button" className={`map-mark mark-${r.access}`} style={at} onClick={() => onToggle(r.token)} aria-label={r.access === "blocked" ? `Let ${r.name} in` : `Block ${r.name}`}>{mark}</button>
          : <span key={r.token} className={`map-mark mark-${r.access}`} style={at}>{mark}</span>;
      })}
    </div>
    <svg className={`map-page${reached ? "" : " map-unreached"}`} viewBox="0 0 84 116" fill="none" aria-hidden="true">
      <rect x="1.5" y="1.5" width="81" height="113" rx="4" />
      <path className={clear === "fix" ? "map-title-fix" : "map-title"} d="M14 20H56" />
      {read === "fix" ? <path className="map-code" d="M34 54 24 64l10 10M50 54l10 10-10 10" /> : <path className="map-text" d="M14 40H70M14 53H70M14 66H58M14 79H70M14 92H46" />}
    </svg>
  </div>;
}
