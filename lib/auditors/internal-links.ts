import { CategoryResult, CrawlContext, Issue } from "../types";
import { matchAll } from "../http";
import { finalize, failCategory } from "./util";

function internalHrefs(html:string,baseUrl:string):string[]{const origin=new URL(baseUrl).origin;return matchAll(/<a[^>]+href\s*=\s*["']([^"'#]+)["']/gi,html).flatMap(m=>{try{const url=new URL(m[1],baseUrl);if(!["http:","https:"].includes(url.protocol)||url.origin!==origin)return [];url.search="";url.hash="";return [url.href.replace(/\/$/,"")];}catch{return [];}}).filter(h=>!/\.(css|js|png|jpg|jpeg|gif|svg|ico|pdf|xml|zip)$/i.test(h));}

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
    return finalize("Internal linking", "internal-links", 10, [
      {
        severity: "critical",
        message: "No internal links found on the homepage",
        fix: "Add internal navigation and contextual links - crawlers discover and weight pages via links.",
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
  if (!/<nav[\s>]/i.test(ctx.homepage.html)) {
    score -= 10;
    issues.push({
      severity: "warning",
      message: "No <nav> element on the homepage",
      fix: "Use a semantic <nav> for primary navigation - it helps crawlers identify your key pages.",
    });
  }

  return finalize("Internal linking", "internal-links", score, issues);
}
