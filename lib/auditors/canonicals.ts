import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { staticElements } from "./static-elements";
import { finalize, failCategory, pageEvidence } from "./util";

export async function auditCanonicals(ctx: CrawlContext): Promise<CategoryResult> {
  const pages: PageData[] = [ctx.homepage, ...ctx.samplePages].filter((p): p is PageData => !!p);
  if (!pages.length) return failCategory("Canonical coverage", "canonicals", "No pages could be crawled", "Make sure the site is reachable.");
  const issues: Issue[] = [];
  let score = 100;
  const absent: PageData[] = [];
  const missingHref: PageData[] = [];
  const invalidHref: {page: PageData; href: string}[] = [];
  const paramPages: PageData[] = [];
  let mismatched = 0;
  let parsed = 0;
  for (const page of pages) {
    // First eligible element only. This bounded static rule does not validate multiple-canonical semantics.
    const tag = staticElements(page.html, 'link').find(node => node.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('canonical'));
    if (!tag) { absent.push(page); continue; }
    const href = tag.getAttribute('href');
    if (!href?.trim()) { missingHref.push(page); continue; }
    let canonical: URL;
    try { canonical = new URL(href, page.url); } catch { invalidHref.push({page,href}); continue; }
    parsed++;
    if (canonical.href !== new URL(page.url).href) mismatched++;
    if ([...canonical.searchParams.keys()].some(name => /^(?:utm_|ref$|fbclid$)/i.test(name))) paramPages.push(page);
  }
  if (absent.length) {
    score -= Math.min(50, absent.length * 15);
    issues.push({severity: absent.length === pages.length ? 'critical' : 'warning', message: `${absent.length}/${pages.length} sampled pages have no canonical tag`, evidence: pageEvidence(ctx,'canonical-absent',absent), fix: 'Review canonical metadata for indexable page templates where duplicate or parameter URLs need consolidation. Sampled absence alone does not establish authority loss or require every utility page to add a canonical.'});
  }
  if (missingHref.length) {
    score -= Math.min(50, missingHref.length * 15);
    issues.push({severity:'warning',message:`${missingHref.length}/${pages.length} sampled pages have a canonical element with missing or empty href`,evidence:pageEvidence(ctx,'canonical-href-missing',missingHref),fix:'Review the affected canonical elements and supply a nonempty intended destination where canonical metadata is applicable; element presence alone does not establish a usable destination.'});
  }
  if (invalidHref.length) {
    score -= Math.min(50, invalidHref.length * 15);
    const samples = invalidHref.slice(0,3).map(({page,href}) => `${page.url.slice(0,256)} -> ${JSON.stringify(href.slice(0,256))}`).join('; ');
    issues.push({severity:'warning',message:`${invalidHref.length}/${pages.length} sampled canonical href values could not be parsed as URLs against their page URLs: ${samples}`,evidence:pageEvidence(ctx,'canonical-href-unparseable',invalidHref.map(({page})=>page)),fix:'Review the affected unparseable canonical href values and correct their URL syntax to the intended destination where canonical metadata is applicable. This is not an absent-element observation or proof of indexing impact.'});
  }
  if (!absent.length && !missingHref.length && !invalidHref.length) issues.push({severity:'pass',message:`All ${pages.length} sampled pages have canonical tags with parseable destinations`,fix:''});
  if (mismatched) issues.push({severity:'warning',optional:true,message:`${mismatched} page${mismatched>1?'s':''} have a canonical pointing to a different exact URL; intended consolidation and redirect equivalence are unverified`,fix:'Review the intended canonical destination and indexing purpose. A different canonical URL is a signal, not a guarantee that crawlers ignore this page; aliases, redirects and intentional consolidation can be valid.'});
  else if (parsed) issues.push({severity:'pass',message:`Canonical URLs match page URLs on ${parsed} sampled pages with parseable destinations`,fix:''});
  if (paramPages.length) issues.push({severity:'warning',optional:true,message:`${paramPages.length} sampled canonical URLs contain parameter-name patterns (utm_*, ref or fbclid); content-selector semantics, tracking purpose and indexing impact are unverified`,evidence:pageEvidence(ctx,'canonical-parameter-name-pattern',paramPages),fix:''});
  return finalize('Canonical coverage','canonicals',score,issues);
}
