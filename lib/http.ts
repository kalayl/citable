import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { safeUrl, publicAddress } from "./safety";
import { AsyncLocalStorage } from "node:async_hooks";
import { FetchFault, type FetchFailure } from './audit-failure';
import { assertInputHost, recordInput } from './audit-inputs';
import {integrationContext} from './test-integration-context';
const signals = new AsyncLocalStorage<AbortSignal>();
export function withFetchSignal<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> { return signals.run(signal, work); }

const UA = "Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)";
/** Carries a crawler's name so rules written for that name apply, and says plainly that the visitor is us. */
export const accessTestAgent = (token: string) => `Mozilla/5.0 (compatible; LLMScoreBot/1.0; access test for ${token}; +https://llmscore.io/bot)`;

function fault(kind:FetchFailure['kind'],stage:FetchFailure['stage'],message:string):FetchFault {
  return new FetchFault({kind,stage,upstreamStatus:null},message);
}
function checkedUrl(input:string,stage:'url'|'redirect'):URL {
  try { assertInputHost(input); return safeUrl(input); } catch { throw fault('unsafe',stage,'Unsafe URL'); }
}
function checkSignal(signal:AbortSignal|undefined) { if(signal?.aborted)throw fault('cancelled','request','Audit cancelled'); }
function transportFault(error:unknown,stage:'dns'|'request'):never {
  if(error instanceof FetchFault)throw error;
  // Only recognized Node transport errors are expected failures. Programming errors remain 500.
  const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
  if(/^(E(NOTFOUND|AI_AGAIN|CONNRESET|CONNREFUSED|HOSTUNREACH|NETUNREACH|PIPE|PROTO)$|ERR_(TLS_|SSL_)|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT$|SELF_SIGNED_CERT_IN_CHAIN$|UNABLE_TO_VERIFY_LEAF_SIGNATURE$)/.test(code))throw fault('transport',stage,'Transport failed');
  if(code==='ETIMEDOUT')throw fault('timeout',stage,'Fetch timeout');
  // Hosts report a failed name lookup with many different codes. The system call identifies all of them.
  if(stage==='dns'&&'syscall' in (error as object)&&(error as {syscall?:unknown}).syscall==='getaddrinfo')throw fault('transport',stage,'Name lookup failed');
  throw error;
}

export interface PinnedResponse {
  status: number; text: string; finalUrl: string; headers: Record<string, string>;
  /** Kept apart because one X-Robots-Tag header can apply to a single crawler and the next to all of them. */
  robotsTags: string[];
  /** Time from sending the last request until its headers arrived. */
  waitedMs: number; bytes: number; truncated: boolean; hops: string[];
}
export interface PinnedOptions { timeoutMs?: number; method?: string; lookupFn?: typeof lookup; requestFn?: typeof httpRequest; userAgent?: string; accept?: string; maxBytes?: number; /** Keep the first maxBytes instead of refusing a larger page. */ truncate?: boolean }

/** DNS-pinned request: resolves A/AAAA, rejects private/loopback/link-local, pins IP to prevent rebinding, follows redirects up to 3 hops. */
export async function pinnedRequest(input: string, options: PinnedOptions = {}): Promise<PinnedResponse> {
  const { timeoutMs = 5000, method = "GET", lookupFn = lookup, requestFn, userAgent = UA, accept = "text/html,application/xml,text/plain", maxBytes = 2_000_000, truncate = false } = options;
  const deadline = Date.now() + Math.min(timeoutMs, 10_000);
  let target = checkedUrl(input,'url');
  const hops: string[] = [];
  const signal = signals.getStore();
  for (let hop = 0; hop <= 3; hop++) {
    checkSignal(signal);
    let dnsTimer: ReturnType<typeof setTimeout> | undefined;
    let dnsAbort: (() => void) | undefined;
    const addresses = await Promise.race([
      lookupFn(target.hostname, { all: true }),
      new Promise<never>((_, reject) => {
        dnsTimer = setTimeout(() => reject(fault('timeout','dns','DNS timeout')), Math.max(1, deadline - Date.now()));
        dnsAbort = () => reject(fault('cancelled','dns','Audit cancelled'));
        signal?.addEventListener("abort", dnsAbort, { once: true });
        if (signal?.aborted) dnsAbort();
      }),
    ]).catch(error=>transportFault(error,'dns')).finally(() => {
      if (dnsTimer) clearTimeout(dnsTimer);
      if (dnsAbort) signal?.removeEventListener("abort", dnsAbort);
    });
    checkSignal(signal);
    if (!addresses.length) throw fault('unknown','dns','Empty DNS answer');
    if (addresses.some((a) => !publicAddress(a.address))) throw fault('unsafe','dns','Private network refused');
    const selected = addresses[0];
    const response = await new Promise<Omit<PinnedResponse, "finalUrl" | "hops">>((resolve, reject) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) { reject(fault('timeout','request','Fetch timeout')); return; }
      const sentAt = Date.now();
      const req = (requestFn || (target.protocol === "https:" ? httpsRequest : httpRequest))(
        target,
        {
          method,
          headers: { "user-agent": userAgent, accept, "accept-encoding": "identity" },
          // Node 20+ autoSelectFamily requests all:true. Returning the legacy
          // scalar callback shape then produces ERR_INVALID_IP_ADDRESS.
          // Both callback contracts return ONLY the already-validated pinned IP.
          lookup: ((_h: string, options: { all?: boolean }, cb: (...args: any[]) => void) => {
            if (options.all) cb(null, [selected]);
            else cb(null, selected.address, selected.family);
          }) as NonNullable<import("node:net").TcpNetConnectOpts["lookup"]>,
          ...(target.protocol === "https:" ? { servername: target.hostname } : {}),
        },
        (res) => {
          const waitedMs = Date.now() - sentAt;
          const chunks: Buffer[] = [];
          let bytes = 0;
          const headers = Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : v ?? ""]));
          const robotsTags = (res.rawHeaders ?? []).flatMap((name, i, all) => i % 2 === 0 && name.toLowerCase() === "x-robots-tag" ? [all[i + 1]] : []);
          const finish = (truncated: boolean) => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8"), headers, robotsTags, waitedMs, bytes: Math.min(bytes, maxBytes), truncated });
          res.on("data", (chunk: Buffer) => {
            const room = maxBytes - bytes;
            bytes += chunk.length;
            if (bytes > maxBytes) {
              if (!truncate) { res.destroy(fault('response_too_large','request','Response too large')); return; }
              if (room > 0) chunks.push(chunk.subarray(0, room));
              finish(true); res.destroy(); return;
            }
            chunks.push(chunk);
          });
          res.on("error", reject);
          res.on("end", () => finish(false));
        }
      );
      const timer = setTimeout(() => req.destroy(fault('timeout','request','Fetch timeout')), remaining);
      const abort = () => req.destroy(fault('cancelled','request','Audit cancelled'));
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      req.on("close", () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); });
      req.on("error", reject);
      req.end();
    }).catch(error=>transportFault(error,'request'));
    if (response.status >= 300 && response.status < 400 && response.headers.location) {
      let redirect:string;
      try { redirect=new URL(response.headers.location, target).href; } catch { throw fault('unknown','redirect','Invalid redirect'); }
      hops.push(target.href);
      target = checkedUrl(redirect,'redirect');
      continue;
    }
    return { ...response, finalUrl: target.href, hops };
  }
  throw fault('redirect_limit','redirect','Too many redirects');
}

/** The reader every check uses: the text of a successful answer, or an empty string. */
export async function pinnedFetch(
  input: string,
  timeoutMs = 5000,
  method = "GET",
  lookupFn: typeof lookup = lookup,
  requestFn?: typeof httpRequest
): Promise<{ status: number; text: string; finalUrl: string; robotsTags?: string[] }> {
  const fixture=integrationContext()?.auditTransport;
  if(fixture){assertInputHost(input);signals.getStore()?.throwIfAborted();const result=await fixture(input,method);assertInputHost(result.finalUrl);return result;}
  const { status, text, finalUrl, robotsTags } = await pinnedRequest(input, { timeoutMs, method, lookupFn, requestFn });
  return { status, text: status >= 200 && status < 300 ? text : "", finalUrl, ...(robotsTags.length ? { robotsTags } : {}) };
}

export type TextObservation = {status:number;text:string;finalUrl:string;robotsTags?:string[]} | {failure:FetchFailure} | null;
/** Detailed core reader; legacy auxiliary fetchText retains its nullable contract. */
export async function fetchTextObservation(url:string,timeoutMs=5000,fetcher:typeof pinnedFetch=pinnedFetch):Promise<TextObservation> {
  try { return await recordInput(url,'GET',()=>fetcher(url,timeoutMs)); }
  catch(error) { if(error instanceof FetchFault)return {failure:error.failure}; throw error; }
}

export async function fetchText(
  url: string,
  timeoutMs = 5000
): Promise<{ status: number; text: string; finalUrl: string } | null> {
  // Security refusals, cancellation and transport errors must all fail closed.
  // Never retry through an unpinned transport.
  try { return await recordInput(url,'GET',()=>pinnedFetch(url, timeoutMs)); } catch { return null; }
}

export async function headCheck(url: string, timeoutMs = 5000, fetcher: typeof pinnedFetch = pinnedFetch): Promise<number> {
  try {
    let res = await recordInput(url,'HEAD',()=>fetcher(url, timeoutMs, "HEAD"));
    if (res.status === 405 || res.status === 501) res = await recordInput(url,'GET',()=>fetcher(url, timeoutMs));
    return res.status;
  } catch { return 0; }
}

/** Extract attribute value from an HTML tag string. */
export function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[2] ?? m[3] ?? null) : null;
}

/** All matches of a regex (with /g) returning the full match array list. */
export function matchAll(re: RegExp, text: string): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  while ((m = r.exec(text)) !== null) {
    out.push(m);
    if (m.index === r.lastIndex) r.lastIndex++;
  }
  return out;
}

/** One pass from left to right, so its time grows with the page and not with how the page is written. */
export function stripTags(html: string): string {
  const lower = html.replace(/[A-Z]+/g, s => s.toLowerCase());
  const out: string[] = [];
  const unclosed = new Set<string>();
  let at = 0;
  scan: while (true) {
    const lt = html.indexOf("<", at);
    if (lt < 0) break;
    out.push(html.slice(at, lt));
    for (const name of ["script", "style"]) {
      if (unclosed.has(name) || !lower.startsWith(`<${name}`, lt)) continue;
      const end = lower.indexOf(`</${name}>`, lt);
      if (end < 0) { unclosed.add(name); continue; }
      out.push(" "); at = end + name.length + 3; continue scan;
    }
    const gt = html.indexOf(">", lt + 1);
    if (gt < 0) { at = lt; break; }
    if (gt === lt + 1) { out.push("<"); at = gt; continue; }
    out.push(" "); at = gt + 1;
  }
  out.push(html.slice(at));
  return out.join("").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
