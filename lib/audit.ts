import { eq, sql as dsql } from "drizzle-orm";
import { getDb } from "@/db";
import { auditCache } from "@/db/schema";
import { AuditResult, CategoryResult, CrawlContext, PageData } from "./types";
import { fetchText, fetchTextObservation, matchAll, pinnedFetch, withFetchSignal, type TextObservation } from "./http";
import { AuditFailure, type FetchFailure } from './audit-failure';
import { safeUrl } from "./safety";
import { tameHtml } from "./html-guard";
import { auditLlmsTxt } from "./auditors/llms-txt";
import { auditLlmsFull } from "./auditors/llms-full";
import { auditJsonLd } from "./auditors/json-ld";
import { auditRobots } from "./auditors/robots";
import { auditExtractability } from "./auditors/extractability";
import { auditSitemap } from "./auditors/sitemap";
import { auditCanonicals } from "./auditors/canonicals";
import { auditOgCards } from "./auditors/og-cards";
import { auditInternalLinks } from "./auditors/internal-links";
import { auditAiVisibility } from "./auditors/ai-visibility";
import { auditContentGaps } from "./auditors/content-gaps";
import { inferBrandIdentity } from "./auditors/brand-identity";
import {digest,PANEL_VERSION,panelIdentity,validateFrozenPanel,type PageReceipt} from "./audit-panel";

import { priorityFixes } from './auditors/util';
import { withAuditInputs, withInputConsumer, recordInput, type InputReceipt } from './audit-inputs';
import { buildMeasurement, issueOutcome, LEGACY_NOTICE, LEGACY_WEIGHTS } from "./audit-measurement";
import { atomicChecks } from './audit-checks';
import { buildVerdict, robotsTextOf } from './verdict';
import { asksUsToStayOut } from './crawlers';
import { testServerAccess } from './server-access';

export const AUDIT_METHOD_VERSION = "heuristic-readiness-v11-server-access";
export function isCurrentAudit(result: AuditResult): boolean {
  return result.methodology?.version === AUDIT_METHOD_VERSION;
}

const WEIGHTS: Record<string, number> = {
  "llms-txt": 0.12,
  "json-ld": 0.12,
  robots: 0.08,
  extractability: 0.12,
  sitemap: 0.08,
  canonicals: 0.08,
  "og-cards": 0.08,
  "llms-full": 0.04,
  "internal-links": 0.08,
  "ai-visibility": 0.12,
  "content-gaps": 0.08,
};

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const AUDIT_TIMEOUT_MS = 30_000;
const MAX_PAGES = 10;
const SERVER_TEST_MS = 8_000;
/** The answer, or null when it takes too long. Extra evidence should never cost the visitor the whole check. */
function within<T>(ms: number, work: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
}

type CacheEntry = { result: AuditResult; at: number };
const globalCache = globalThis as unknown as { __auditCache?: Map<string, CacheEntry> };
const cache = (globalCache.__auditCache ||= new Map<string, CacheEntry>());

function getMemCachedAudit(domain: string): AuditResult | null {
  const entry = cache.get(domain.toLowerCase());
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(domain.toLowerCase());
    return null;
  }
  return isCurrentAudit(entry.result) ? entry.result : null;
}

/** Check in-memory then DB cache for a fresh audit result (1h TTL). */
export async function getCachedAudit(domain: string): Promise<AuditResult | null> {
  const key = domain.toLowerCase();
  const mem = getMemCachedAudit(key);
  if (mem) return mem;
  const db = getDb();
  if (!db) return null;
  try {
    const rows = await db
      .select()
      .from(auditCache)
      .where(eq(auditCache.domain, key))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.expiresAt.getTime() < Date.now()) {
      await db.delete(auditCache).where(eq(auditCache.domain, key));
      return null;
    }
    const result = row.result as AuditResult;
    if (!isCurrentAudit(result)) return null;
    cache.set(key, { result, at: row.createdAt.getTime() });
    return result;
  } catch (err) {
    console.error("[audit] DB cache read failed:", err);
    return null;
  }
}

async function setDbCachedAudit(domain: string, result: AuditResult): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    const values = {
      domain: domain.toLowerCase(),
      result,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + CACHE_TTL_MS),
    };
    await db
      .insert(auditCache)
      .values(values)
      .onConflictDoUpdate({ target: auditCache.domain, set: values });
    // The privacy page promises this. Bounded, so one check never pays for a long clean-up.
    await db.execute(dsql`DELETE FROM audit_cache WHERE domain IN (SELECT domain FROM audit_cache WHERE expires_at < now() ORDER BY expires_at LIMIT 200)`);
  } catch (err) {
    console.error("[audit] DB cache write failed:", err);
  }
}

export function normalizeUrl(input: string): { baseUrl: string; domain: string } | null {
  try {
    const u = safeUrl(input);
    return { baseUrl: `${u.protocol}//${u.host}`, domain: u.host.toLowerCase() };
  } catch {
    return null;
  }
}

type ContextReader=(url:string,timeoutMs?:number)=>Promise<TextObservation>;
export async function fetchSitemapUrls(baseUrl: string, read:ContextReader=fetchTextObservation): Promise<string[]> {
  const candidates = [`${baseUrl}/sitemap.xml`, `${baseUrl}/sitemap_index.xml`];
  for (const c of candidates) {
    const res = await read(c, 8000);
    if (!res || 'failure' in res || res.status !== 200 || !res.text.includes("<")) continue;
    let xml = res.text;
    if (/<sitemapindex/i.test(xml)) {
      const children = matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi, xml)
        .map((m) => m[1])
        .slice(0, 3);
      const parts = await Promise.all(children.map((u) => read(u, 8000)));
      xml = parts.map((p) => p && !('failure' in p) ? p.text : "").join("\n");
    }
    const urls = matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi, xml)
      .map((m) => m[1])
      .filter((u) => /^https?:\/\//.test(u) && !u.endsWith(".xml"));
    if (urls.length > 0) return [...new Set(urls)];
  }
  return [];
}

async function fetchPage(url: string, read:ContextReader): Promise<{page:PageData|null;failure?:FetchFailure}> {
  const res = await read(url, 5000);
  if (!res) return {page:null,failure:{kind:'unknown',upstreamStatus:null,stage:null}};
  if ('failure' in res)return {page:null,failure:res.failure};
  const page:PageData={ url: res.finalUrl, status: res.status, html: tameHtml(res.text), ...(res.robotsTags?{robotsTags:res.robotsTags}:{}) };
  if(res.status<100||res.status>599)return {page,failure:{kind:'unknown',upstreamStatus:null,stage:null}};
  return {page,...(res.status!==200?{failure:{kind:'upstream_http' as const,upstreamStatus:res.status,stage:null}}:!res.text.length?{failure:{kind:'empty_body' as const,upstreamStatus:200,stage:null}}:{})};
}

/** Many sites send example.com to www.example.com, or the other way. Their pages, links and sitemap all use the second address. */
function settledOrigin(asked: string, landed: string | undefined): string {
  try {
    const from = new URL(asked), to = safeUrl(landed ?? asked);
    const bare = (host: string) => host.replace(/^www\./, "");
    return to.host !== from.host && bare(to.host) === bare(from.host) && to.protocol === "https:" ? to.origin : asked;
  } catch { return asked; }
}

export async function buildContext(askedUrl: string, domain: string, frozen?:string[], read:ContextReader=fetchTextObservation, keepHost=false): Promise<CrawlContext> {
  const startedAt=new Date().toISOString();
  const [home, sitemapUrls] = await Promise.all([
    fetchPage(askedUrl + "/",read),
    fetchSitemapUrls(askedUrl,read),
  ]);
  const homepage=home.page;
  // A frozen panel and a tracked site name their exact host, so those never move.
  const baseUrl = frozen || keepHost ? askedUrl : settledOrigin(askedUrl, homepage?.url);

  let candidates: string[] = [];
  if (sitemapUrls.length > 0) {
    candidates = sitemapUrls.filter((u) => { try { return safeUrl(u).origin === baseUrl && u.replace(/\/$/, "") !== baseUrl; } catch { return false; } });
  } else if (homepage) {
    candidates = matchAll(/<a[^>]+href\s*=\s*["']([^"'#]+)["']/gi, homepage.html)
      .map((m) => m[1])
      .filter((h) => h.startsWith("/") && h.length > 1)
      .map((h) => baseUrl + h.split("?")[0]);
  }
  const uniq = [...new Set(candidates)].filter(u=>{try{const parsed=safeUrl(u);return parsed.origin===baseUrl&&parsed.href!==baseUrl+"/"&&!parsed.hash&&parsed.href===u&&!/\.(css|js|png|jpg|jpeg|svg|ico|pdf|xml|zip)$/i.test(parsed.pathname);}catch{return false;}});
  const n = Math.min(MAX_PAGES - 1, uniq.length, 9);
  const picked: string[] = [];
  for (let i = 0; i < n; i++) {
    picked.push(uniq[Math.floor((i * uniq.length) / n)]);
  }

  const selected=frozen?validateFrozenPanel(baseUrl,frozen):[baseUrl+'/',...picked];
  const requested=selected.slice(1);
  // Bound simultaneous page reads. Keep the same selected panel and never replace
  // failed pages with easier successes or retry through an unpinned transport.
  const results: Awaited<ReturnType<typeof fetchPage>>[] = [];
  for (let start = 0; start < requested.length; start += 3) {
    results.push(...await Promise.all(requested.slice(start,start+3).map(u=>fetchPage(u,read))));
  }
  const fetched = results.map(p=>p.page);
  const samplePages = fetched.filter(
    (p): p is PageData => !!p && p.status === 200 && p.html.length > 0
  );

  return {
    baseUrl,
    domain,
    homepage: homepage && homepage.status === 200 && homepage.html.length > 0 ? homepage : null,
    ...(home.failure?{homepageFailure:home.failure}:{}),
    samplePages,
    sitemapUrls,
    panel:{version:PANEL_VERSION,selection:frozen?'frozen-rerun':sitemapUrls.length?'sitemap-spread':'homepage-links',selected,excluded:frozen?[]:[...new Set(sitemapUrls.length?sitemapUrls:candidates)].filter(u=>!selected.includes(u)).map(url=>({url,reason:(()=>{try{return safeUrl(url).origin!==baseUrl?'off_origin':!uniq.includes(url)?'non_page_or_homepage':'sample_limit';}catch{return 'unsafe_url';}})()})),receipts:[home,...results].map(({page:p,failure},i):PageReceipt=>({requestedUrl:selected[i],finalUrl:p?.url||null,status:p?.status??failure?.upstreamStatus??null,outcome:p&&p.status===200&&p.html.length?'ok':'failed',evaluatedTextSha256:p&&p.status===200&&p.html.length?digest(p.html):null,...(failure?{failure}:{})})),startedAt,finishedAt:new Date().toISOString(),panelSha256:panelIdentity(selected),limitations:["Excluded list contains discovered candidates only, not all site pages.","Sitemap indexes read at most three child files; discovery may be incomplete.","HTML hashes describe decoded evaluated text, not raw response bytes. Failed reads retain safe failure kind/stage when available; historical missing reasons remain unknown.","Auxiliary files and sitemap status-check URL scopes are live, not frozen. Aggregate comparability is unverified."]},
  };
}

export async function runAudit(
  inputUrl: string,
  options: { fresh?: boolean; panelUrls?:string[]; ownedHosts?:string[]; noCache?:boolean } = {},
  // Internal dependency seam, never accepted from the API request body.
  read:ContextReader=fetchTextObservation
): Promise<AuditResult> {
  const norm = normalizeUrl(inputUrl);
  if (!norm) throw new Error("Invalid URL");

  if(options.panelUrls)validateFrozenPanel(norm.baseUrl,options.panelUrls);
  const cached = options.fresh||options.panelUrls ? null : await getCachedAudit(norm.domain);
  if (cached) return cached;

  const controller = new AbortController();
  const receipts:InputReceipt[]=[];
  const work = withAuditInputs(receipts,options.ownedHosts,()=>withFetchSignal(controller.signal, async (): Promise<AuditResult> => {
    const scopedRead:ContextReader=read===fetchTextObservation?read:(url,timeout)=>recordInput(url,'GET',()=>read(url,timeout));
    // Tracked and frozen checks repeat a fixed set of requests, so nothing is added to them.
    const open = read===fetchTextObservation && !options.panelUrls && !options.ownedHosts;
    if (open) {
      // Read outside the evidence log: this only decides whether we may look at all.
      const rules = await pinnedFetch(`${norm.baseUrl}/robots.txt`).catch(() => null);
      if (asksUsToStayOut(robotsTextOf(rules), '/')) throw new AuditFailure({kind:'asked_to_stay_out',upstreamStatus:null,stage:null});
    }
    const ctx = await buildContext(norm.baseUrl, norm.domain,options.panelUrls,scopedRead,!!options.ownedHosts);
    if (!ctx.homepage) throw new AuditFailure(ctx.homepageFailure??{kind:'unknown',upstreamStatus:null,stage:null});

    // Kept from the crawler check so the verdict never reads robots.txt a second time.
    let robots: Awaited<ReturnType<typeof fetchText>> = null;
    const categories: CategoryResult[] = await Promise.all([
      withInputConsumer('llms-txt',()=>auditLlmsTxt(ctx)),
      withInputConsumer('llms-full',()=>auditLlmsFull(ctx)),
      withInputConsumer('json-ld',()=>auditJsonLd(ctx)),
      withInputConsumer('robots',()=>auditRobots(ctx,async(url,timeout)=>robots=await fetchText(url,timeout))),
      withInputConsumer('extractability',()=>auditExtractability(ctx)),
      withInputConsumer('sitemap',()=>auditSitemap(ctx)),
      withInputConsumer('canonicals',()=>auditCanonicals(ctx)),
      withInputConsumer('og-cards',()=>auditOgCards(ctx)),
      withInputConsumer('internal-links',()=>auditInternalLinks(ctx)),
      withInputConsumer('ai-visibility',()=>auditAiVisibility(ctx)),
      withInputConsumer('content-gaps',()=>auditContentGaps(ctx)),
    ]);

    // After the other checks, so the site never answers both at once and a limit on visitors isn't mistaken for a block.
    const server = open ? await within(SERVER_TEST_MS, testServerAccess(ctx.homepage.url, robotsTextOf(robots))) : null;

    const overallScore = Math.round(
      categories.reduce((sum, c) => sum + c.score * (WEIGHTS[c.key] ?? 0), 0)
    );

    const checks = atomicChecks(ctx,categories,receipts);
    const measurement = buildMeasurement(categories, checks, ctx.panel);
    for (const category of categories) {
      category.measurement = { observations: measurement.observations.filter(o => o.category === category.key) };
      for (const issue of category.issues) issue.outcome = issueOutcome(issue, checks);
      category.topFixes = category.issues.filter(i=>i.outcome === "Confirmed issue" && i.fix && !i.optional).slice(0,3).map(i=>i.fix);
    }
    const topFixes = priorityFixes(categories);

    const result: AuditResult = {
      verdict: buildVerdict({ ctx, categories, robots, server }),
      measurement,
      legacyScore: {experimental:true,certification:false,riskIndicator:false,calculation:LEGACY_NOTICE,weights:LEGACY_WEIGHTS,limitations:['Fixed-weight legacy heuristics retain unknown-input and optional-convention behavior; not a measurement of adequacy.','Brand and entity metadata attainable ceiling is 75/100; external identity and unused allowance are not evaluated.']},
      trackingEvidence:{version:'native-inputs-v1',receipts,checks,limitations:['Only bounded confirmed rules have atomic identities; unrepresented rules remain not measured.','All actual auxiliary calls retained by consumer; discovery scopes may differ.','No aggregate comparability or accuracy claim.']},
      domain: norm.domain,
      url: ctx.baseUrl,
      overallScore,
      categories,
      topFixes,
      crawledAt: new Date().toISOString(),
      pagesCrawled: (ctx.homepage ? 1 : 0) + ctx.samplePages.length,
      methodology: {
        version: AUDIT_METHOD_VERSION,
        sourceVersion: process.env.VERCEL_GIT_COMMIT_SHA || null,
        kind: "heuristic-readiness",
        pageUrls: [ctx.homepage, ...ctx.samplePages].filter((p): p is PageData => !!p).map(p => p.url),
        panel:ctx.panel,
        brandIdentity: inferBrandIdentity(ctx),
        limitations: ["Priority is issue severity, explicitly evidenced affected sampled scope, then stable input order; goal fit, effort and usefulness are unverified. Optional conventions are not priority fixes. Scores are not calibrated outcomes.", "Static parser observations exclude common inert/raw-text ancestors, not browser-rendered completeness or semantic validity.", "Self-declared site metadata, not verified ownership.", "Successful sampled pages only; not a full-site audit.", "No real AI answers, citations, rankings or conversion outcomes measured.", "Method changes are new measurements, not retroactive equivalence.", "Content word counts and page-type patterns are heuristic observations; relevance and site-wide absence are unverified. Auxiliary transport failures must not be read as absence.", "Brand and entity metadata is a legacy heuristic category with a 75/100 attainable ceiling; 15 external-identity points and 10 unused allowance points are not evaluated, not evidence of absence."],
      },
    };
    controller.signal.throwIfAborted();
    if(!options.panelUrls&&!options.noCache){if (cache.size >= 1000) cache.delete(cache.keys().next().value!);
    cache.set(norm.domain, { result, at: Date.now() });
    await setDbCachedAudit(norm.domain, result);}

    return result;
  }));

  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AuditFailure({kind:'timeout',upstreamStatus:null,stage:'audit'})), AUDIT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer!);
    controller.abort();
  }
}
