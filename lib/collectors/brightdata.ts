import { type CollectionInput, type Observation, type Citation, type Collector, type Submission, type Poll, CollectorError, PARSER_VERSION, evidence, boundedText, retryAfter } from "./types";
import { publicAddress } from "../safety";
const API = "https://api.brightdata.com";
const DATASETS = { chatgpt_search: "gd_m7aof0k82r803d5bjm", perplexity_search: "gd_m7dhdot1vw9a7gc1n" };
type RecordData = Record<string, unknown>;
const object = (v: unknown): RecordData => v && typeof v === "object" && !Array.isArray(v) ? v as RecordData : {};
const text = (v: unknown) => typeof v === "string" ? v : null;
function link(v: unknown) { try { const u = new URL(String(v)); if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || !u.hostname.includes(".") || /^(localhost|.*\.local)$/i.test(u.hostname) || (/^[\d.:\[\]]+$/.test(u.hostname) && !publicAddress(u.hostname.replace(/[\[\]]/g, "")))) return null; return u.href; } catch { return null; } }
function citations(value: unknown, relation: Citation["relation"], qa: string[], paragraph: number | null = null): Citation[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) { qa.push("citation_schema_drift"); return []; }
  if (value.length > 100) qa.push("source_limit_exceeded");
  return value.slice(0, 100).flatMap((v) => { const c = object(v), url = link(c.url ?? c.href); if (!url) { qa.push("invalid_source_url"); return []; } return [{ url, title: text(c.title ?? c.text), relation, position: typeof c.position === "number" ? c.position : typeof c.index === "number" ? c.index : null, paragraph }]; });
}
export function requestMetadata(i: CollectionInput, zone?: string): { path: string; body: object } {
  if (i.prompt.length > 4096 || !i.prompt.trim()) throw new CollectorError("invalid_prompt");
  if (i.surface === "google_ai_overview") { if (!zone || !/^[a-zA-Z0-9_-]{1,80}$/.test(zone)) throw new CollectorError("unconfigured"); const q = new URLSearchParams({ q: i.prompt, gl: i.locale.country, hl: i.locale.promptLanguage, brd_ai_overview: "2", brd_json: "1", brd_mobile: i.locale.device === "mobile" ? "1" : "0" }); return { path: "/request", body: { zone, url: `https://www.google.com/search?${q}`, format: "raw" } }; }
  // Country is documented; independent UI language/device controls are not. Never invent them.
  return { path: `/datasets/v3/trigger?dataset_id=${DATASETS[i.surface]}&include_errors=true&format=json&notify=false`, body: [{ url: i.surface === "chatgpt_search" ? "https://chatgpt.com/" : "https://www.perplexity.ai", prompt: i.prompt, country: i.locale.country, index: i.repeat, ...(i.surface === "chatgpt_search" ? { web_search: true, require_sources: false } : {}) }] };
}
export function parseObservation(raw: string, i: CollectionInput, snapshotId: string | null, request: object, warning = ""): Observation {
  const rawInfo = evidence(raw); let parsed: unknown; try { parsed = JSON.parse(raw); } catch { throw new CollectorError("invalid_json"); }
  const qa: string[] = []; if (Array.isArray(parsed) && parsed.length !== 1) qa.push("unexpected_record_count");
  const r = object(Array.isArray(parsed) ? parsed[0] : parsed);
  const o: Observation = { input: i, status: "ok", reason: null, answer: text(r.answer_text) || "", citations: [], observed: { country: text(r.country) || null, interfaceLanguage: text(r.answer_html)?.match(/<html[^>]*\blang=["']([^"']+)/i)?.[1] || null, answerLanguage: null, device: null, model: text(r.model), sessionProfile: null, search: typeof r.web_search_triggered === "boolean" ? r.web_search_triggered : null, at: text(r.prompt_sent_at ?? r.timestamp) }, provenance: { provider: "brightdata", apiVersion: i.surface === "google_ai_overview" ? "serp-request" : "datasets-v3", parserVersion: PARSER_VERSION, snapshotId, receivedAt: new Date().toISOString(), request, ...rawInfo, reportedMicros: null }, raw, qa };
  if (r.error || r.error_code) { o.status = "failed"; o.reason = "provider_record_error"; return o; }
  if (text(r.prompt) && r.prompt !== i.prompt) qa.push("prompt_mismatch");
  if (i.surface === "google_ai_overview") {
    o.serp={completed:Boolean(r.ai_overview)||Array.isArray(r.organic)||r.engine==='google'||/AI Overview did not appear/i.test(warning),overviewPresent:r.ai_overview?true:null,localeComparable:true};
    o.observed.search = null; const aio = object(r.ai_overview);
    if (!r.ai_overview) {
      if (/AI Overview did not appear/i.test(warning) || Array.isArray(r.organic) || r.engine === "google") { o.status = "no_overview"; o.reason = "overview_absent"; o.serp.overviewPresent=false; }
      else { o.status = "partial"; qa.push("serp_schema_drift"); }
    } else if (!Array.isArray(aio.texts) || !Array.isArray(aio.references)) { o.status = "partial"; qa.push("aio_schema_drift"); }
    else {
      const refs = aio.references.map(object); const parts: string[] = [];
      function walk(values: unknown[], depth = 0) { if (depth > 6 || parts.length > 100) { qa.push("aio_structure_limit"); return; } for (const v of values.slice(0, 100)) { const p = object(v); if (text(p.snippet)) { const paragraph = parts.length; parts.push(String(p.snippet)); if (Array.isArray(p.reference_indexes)) for (const idx of p.reference_indexes.slice(0, 100)) { const ref = refs.find((r) => r.index === idx); if (ref) o.citations.push(...citations([ref], "inline", qa, paragraph)); else qa.push("unresolved_reference_index"); } } if (Array.isArray(p.list)) walk(p.list, depth + 1); } }
      walk(aio.texts); o.answer = parts.join("\n\n"); o.citations.push(...citations(aio.references, "supporting", qa)); if (!o.answer) { o.status = "partial"; qa.push("empty_overview"); }
    }
  } else {
    o.citations = [...citations(r.citations, "inline", qa), ...citations(r.sources, "supporting", qa), ...citations(r.search_sources, "search", qa), ...citations(r.links_attached, "attached", qa)];
    if (!o.answer) { o.status = "partial"; qa.push("missing_answer_text"); }
    if (i.surface === "chatgpt_search" && o.observed.search === false) o.status = "search_not_triggered";
    if (i.surface === "chatgpt_search" && o.observed.search === null) { o.status = "partial"; qa.push("missing_search_observation"); }
    // Perplexity sources are not verified inline spans. Keep their supporting relation.
  }
  if (o.observed.country && o.observed.country.toLowerCase() !== i.locale.country) {qa.push("country_mismatch");if(o.serp)o.serp.localeComparable=false;}
  if (qa.length && o.status === "ok") o.status = "partial";
  o.qa = [...new Set(qa)]; o.reason ||= o.qa[0] || null; o.citations = o.citations.slice(0, 300); return o;
}
export class BrightDataCollector implements Collector {
  constructor(private key: string, private zone?: string, private transport: typeof fetch = fetch) {}
  private async call(path: string, body?: object) {
    let res: Response; try { res = await this.transport(API + path, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: "error", signal: AbortSignal.timeout(20_000) }); }
    catch { throw new CollectorError("transport_error", Boolean(body)); }
    if (!res.ok && res.status !== 202) throw new CollectorError(res.status === 401 || res.status === 403 ? "blocked_access" : res.status === 429 ? "rate_limited" : "provider_http_error", Boolean(body) && res.status >= 500, retryAfter(res.headers.get("retry-after")));
    return res;
  }
  async submit(i: CollectionInput): Promise<Submission> {
    const request = requestMetadata(i, this.zone), res = await this.call(request.path, request.body);
    let raw: string; try { raw = await boundedText(res); } catch { throw new CollectorError("submission_response_unreadable", true); }
    if (i.surface === "google_ai_overview") { try { return { kind: "observation", observation: parseObservation(raw, i, null, request, res.headers.get("x-brd-warning") || "") }; } catch { throw new CollectorError("submission_parse_error", true); } }
    let data: RecordData; try { data = object(JSON.parse(raw)); } catch { throw new CollectorError("submission_parse_error", true); }
    if (!text(data.snapshot_id)?.match(/^s_[a-zA-Z0-9_-]{1,128}$/)) throw new CollectorError("missing_snapshot_id", true);
    return { kind: "snapshot", snapshotId: String(data.snapshot_id), request };
  }
  async poll(i: CollectionInput, snapshotId: string, request: object): Promise<Poll> {
    if (!/^s_[a-zA-Z0-9_-]{1,128}$/.test(snapshotId)) throw new CollectorError("invalid_snapshot_id");
    const res = await this.call(`/datasets/v3/snapshot/${snapshotId}?format=json`);
    if (res.status === 202) { await res.body?.cancel(); return { kind: "pending", retryAfter: retryAfter(res.headers.get("retry-after")) }; }
    const raw = await boundedText(res); let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return {kind:'observation',observation:parserFailure(raw,i,snapshotId,request)};}
    if (!Array.isArray(parsed) && ["running", "building"].includes(String(object(parsed).status))) return { kind: "pending", retryAfter: 60 };
    try{return { kind: "observation", observation: parseObservation(raw, i, snapshotId, request) };}catch{return {kind:'observation',observation:parserFailure(raw,i,snapshotId,request)};}
  }
}
function parserFailure(raw:string,i:CollectionInput,snapshotId:string|null,request:object):Observation{return {input:i,status:'partial',reason:'terminal_parser_failure',answer:'',citations:[],raw,qa:['terminal_parser_failure'],observed:{country:null,interfaceLanguage:null,answerLanguage:null,device:null,model:null,sessionProfile:null,search:null,at:null},provenance:{provider:'brightdata',apiVersion:'datasets-v3',parserVersion:PARSER_VERSION,snapshotId,receivedAt:new Date().toISOString(),request,...evidence(raw),reportedMicros:null}};}
