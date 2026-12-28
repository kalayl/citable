import { CategoryResult, CrawlContext, Issue } from "../types";
import { staticElements } from './static-elements';
import { finalize, failCategory } from "./util";

/** Parser-observed static anchors, excluding common inert/raw-text ancestors.
 * Same-origin HTTP(S) targets have query/fragment/trailing slash normalized;
 * fragment-only navigation and existing asset classes are excluded.
 * This is not browser-conformant HTML, rendered navigation or a reachability crawl.
 */
function internalHrefs(html: string, baseUrl: string): string[] {
  const origin = new URL(baseUrl).origin;
  return staticElements(html, 'a').flatMap(node => {
    const href = node.getAttribute('href')?.trim();
    if (!href || href.startsWith('#')) return [];
    try {
      const url = new URL(href, baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) return [];
      url.search = '';
      url.hash = '';
      const normalized = url.href.replace(/\/$/, '');
      return /\.(css|js|png|jpg|jpeg|gif|svg|ico|pdf|xml|zip)$/i.test(normalized) ? [] : [normalized];
    } catch { return []; }
  });
}

export async function auditInternalLinks(ctx: CrawlContext): Promise<CategoryResult> {
  if (!ctx.homepage) {
    return failCategory("Internal linking", "internal-links", "Could not fetch homepage", "Make sure the homepage is reachable.");
  }

  const issues: Issue[] = [];
  let score = 100;

  // Observed link sets only; sampled pages need not be reachable from homepage.
  const oneClick = new Set(internalHrefs(ctx.homepage.html, ctx.homepage.url));
  const twoClick = new Set(oneClick);
  for (const p of ctx.samplePages) {
    internalHrefs(p.html, p.url).forEach((h) => twoClick.add(h));
  }
  twoClick.add(ctx.baseUrl);

  if (oneClick.size === 0) {
    return finalize("Internal linking", "internal-links", 100, [
      {
        severity: "warning", optional: true,
        message: "No internal links observed on the sampled static homepage; navigation need and rendered links are unverified",
        fix: "",
      },
    ]);
  }
  issues.push({ severity: "pass", message: `${oneClick.size} internal links on homepage`, fix: "" });

  // Sampled link union is not BFS and cannot establish click depth or orphanhood.
  if (ctx.sitemapUrls.length > 0) {
    const norm = (u: string) => u.split("?")[0].replace(/\/$/, "");
    const reach = new Set([...twoClick].map(norm));
    const orphans = ctx.sitemapUrls.map(norm).filter((u) => !reach.has(u));
    // Disclosure only: an incomplete union cannot establish reachability.
    if (orphans.length > 0) {
      issues.push({severity:"warning",optional:true,message:`${orphans.length}/${ctx.sitemapUrls.length} sitemap URLs were not observed in links from sampled pages; reachability and click depth are unknown`,fix:"Review a bounded breadth-first crawl before proposing link changes."});
    }
  }
  // Nav depth signal: nav present?
  if (!staticElements(ctx.homepage.html, "nav").length) {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No parser-observed <nav> element on the sampled homepage; navigation applicability is unverified",
      fix: "",
    });
  }

  return finalize("Internal linking", "internal-links", score, issues);
}
