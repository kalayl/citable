import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { safeUrl, publicAddress } from "./safety";
import { AsyncLocalStorage } from "node:async_hooks";
const signals = new AsyncLocalStorage<AbortSignal>();
export function withFetchSignal<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> { return signals.run(signal, work); }

const UA = "Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)";

/** DNS-pinned fetch: resolves A/AAAA, rejects private/loopback/link-local, pins IP to prevent rebinding, follows redirects up to 3 hops. */
export async function pinnedFetch(
  input: string,
  timeoutMs = 5000,
  method = "GET",
  lookupFn: typeof lookup = lookup
): Promise<{ status: number; text: string; finalUrl: string }> {
  const deadline = Date.now() + Math.min(timeoutMs, 10_000);
  let target = safeUrl(input);
  const signal = signals.getStore();
  for (let hop = 0; hop <= 3; hop++) {
    signal?.throwIfAborted();
    let dnsTimer: ReturnType<typeof setTimeout> | undefined;
    const addresses = await Promise.race([
      lookupFn(target.hostname, { all: true }),
      new Promise<never>((_, reject) => {
        dnsTimer = setTimeout(() => reject(new Error("DNS timeout")), Math.max(1, deadline - Date.now()));
      }),
    ]).finally(() => { if (dnsTimer) clearTimeout(dnsTimer); });
    if (!addresses.length || addresses.some((a) => !publicAddress(a.address))) throw new Error("Private network refused");
    const selected = addresses[0];
    const response = await new Promise<{ status: number; text: string; location?: string }>((resolve, reject) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) { reject(new Error("Fetch timeout")); return; }
      const req = (target.protocol === "https:" ? httpsRequest : httpRequest)(
        target,
        {
          method,
          headers: { "user-agent": UA, accept: "text/html,application/xml,text/plain", "accept-encoding": "identity" },
          lookup: (_h: string, _o: unknown, cb: (err: NodeJS.ErrnoException | null, address: string, family: number) => void) =>
            cb(null, selected.address, selected.family),
        },
        (res) => {
          const chunks: Buffer[] = [];
          let bytes = 0;
          res.on("data", (chunk: Buffer) => {
            bytes += chunk.length;
            if (bytes > 2_000_000) { res.destroy(new Error("Response too large")); return; }
            chunks.push(chunk);
          });
          res.on("error", reject);
          res.on("end", () =>
            resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8"), location: res.headers.location })
          );
        }
      );
      const timer = setTimeout(() => req.destroy(new Error("Fetch timeout")), remaining);
      const abort = () => req.destroy(new Error("Audit cancelled"));
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      req.on("close", () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); });
      req.on("error", reject);
      req.end();
    });
    if (response.status >= 300 && response.status < 400 && response.location) {
      target = safeUrl(new URL(response.location, target).href);
      continue;
    }
    return { status: response.status, text: response.status >= 200 && response.status < 300 ? response.text : "", finalUrl: target.href };
  }
  throw new Error("Too many redirects");
}

export async function fetchText(
  url: string,
  timeoutMs = 5000
): Promise<{ status: number; text: string; finalUrl: string } | null> {
  try { return await pinnedFetch(url, timeoutMs); } catch { return null; }
}

export async function headCheck(url: string, timeoutMs = 5000): Promise<number> {
  try {
    let res = await pinnedFetch(url, timeoutMs, "HEAD");
    if (res.status === 405 || res.status === 501) res = await pinnedFetch(url, timeoutMs);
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

export function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
