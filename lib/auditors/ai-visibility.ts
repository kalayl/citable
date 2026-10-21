import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { attr, fetchText, matchAll } from "../http";
import { inferBrandIdentity, mentionsBrand, organizationNodes } from "./brand-identity";
import { finalize, failCategory } from "./util";

/**
 * AI Visibility auditor — checks whether a brand is likely to appear
 * in AI-generated answers. Lightweight v1: no LLM API calls, instead
 * inspects signals that correlate with AI citation:
 *
 * 1. Brand name presence in title tags, meta descriptions, H1s
 * 2. Organization JSON-LD with brand identifiers (name, logo, sameAs)
 * 3. Brand consistency across pages (same name in title/schema)
 * 4. External knowledge signals (Wikidata/Wikipedia entity, Crunchbase)
 * 5. llms.txt brand mention
 * 6. Sitemap "about" / "contact" / brand page existence
 */



function checkBrandInTitle(html: string, brand: string): boolean {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch) return false;
  return mentionsBrand(titleMatch[1], brand);
}

function checkBrandInMeta(html: string, brand: string): boolean {
  return matchAll(/<meta\b[^>]*>/gi, html).some(m =>
    attr(m[0], "name")?.toLowerCase() === "description" && mentionsBrand(attr(m[0], "content") ?? "", brand)
  );
}

function checkBrandInH1(html: string, brand: string): boolean {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (!h1Match) return false;
  return mentionsBrand(h1Match[1], brand);
}

function extractSameAsCount(jsonLdBlocks: string[]): number {
  let count = 0;
  for (const block of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(block.trim());
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed["@graph"] && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];
      for (const n of nodes) {
        if (n && n["@type"] === "Organization" && Array.isArray(n.sameAs)) {
          count += n.sameAs.length;
        }
      }
    } catch {
      // invalid JSON
    }
  }
  return count;
}

async function checkWikidata(domain: string): Promise<boolean> {
  // Check if domain has a Wikidata entity via the MediaWiki API
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(domain)}&language=en&format=json&limit=1`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)" },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return false;
    const data = await res.json();
    return data.search && data.search.length > 0;
  } catch {
    return false;
  }
}

async function checkCrunchbase(domain: string): Promise<boolean> {
  // Lightweight check: does Crunchbase have a page for this domain?
  const url = `https://www.crunchbase.com/organization/${domain.replace(/\./g, "-")}`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "user-agent": "Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)" },
      redirect: "manual",
      signal: ctrl.signal,
    });
    clearTimeout(t);
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  }
}

export async function auditAiVisibility(ctx: CrawlContext): Promise<CategoryResult> {
  if (!ctx.homepage) {
    return failCategory(
      "AI visibility",
      "ai-visibility",
      "Could not fetch homepage",
      "Make sure your homepage is reachable."
    );
  }

  const issues: Issue[] = [];
  let score = 0;
  const identity = inferBrandIdentity(ctx);
  const brand = identity.name;
  const pages: PageData[] = [ctx.homepage, ...ctx.samplePages];
  const missingTitles = pages.filter(p => !/<title[^>]*>\s*\S[\s\S]*?<\/title>/i.test(p.html)).length;
  if (missingTitles) issues.push({ severity: "critical", message: `Missing <title> on ${missingTitles}/${pages.length} pages`, fix: "Add a descriptive, nonempty title to each page." });
  if (!brand) issues.push({ severity: "warning", message: `Brand identity is uncertain: ${identity.reason} Brand-presence checks were not evaluated.`, fix: "" });
  else issues.push({ severity: "pass", message: `Observed brand identity "${brand}" from ${identity.sources.join(" and ")}`, fix: "" });

  if (brand) {

  // 1. Brand name in title tags (25 points)
  const titleHits = pages.filter((p) => checkBrandInTitle(p.html, brand)).length;
  const titleRatio = titleHits / pages.length;
  score += Math.round(titleRatio * 25);
  if (titleRatio < 0.5) {
    issues.push({
      severity: titleRatio === 0 ? "critical" : "warning",
      message: `Brand name "${brand}" appears in ${titleHits}/${pages.length} page titles`,
      fix: `Include your brand name in <title> tags on every page. AI systems use titles to attribute citations.`,
    });
  } else {
    issues.push({ severity: "pass", message: `Brand name in ${titleHits}/${pages.length} page titles`, fix: "" });
  }

  // 2. Brand in meta descriptions (10 points)
  const metaHits = pages.filter((p) => checkBrandInMeta(p.html, brand)).length;
  const metaRatio = metaHits / pages.length;
  score += Math.round(metaRatio * 10);
  if (metaRatio < 0.3) {
    issues.push({
      severity: "warning",
      message: `Brand name missing from ${pages.length - metaHits}/${pages.length} meta descriptions`,
      fix: "Consider mentioning the observed brand where useful to readers. Brand omission alone is not a metadata defect or evidence of reduced AI citations; retain accurate descriptions.",
    });
  } else {
    issues.push({ severity: "pass", message: "Brand name present in meta descriptions", fix: "" });
  }

  // 3. Brand in H1 (10 points)
  const h1Hits = pages.filter((p) => checkBrandInH1(p.html, brand)).length;
  score += Math.round((h1Hits / pages.length) * 10);
  }

  // 4. Organization JSON-LD with brand name (20 points)
  const jsonLdBlocks = matchAll(
    /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ctx.homepage.html
  ).map((m) => m[1]);

  const orgName = identity.organizationName;
  if (orgName) {
    score += 10;
    issues.push({ severity: "pass", message: `Organization schema with name "${orgName}" found`, fix: "" });
  } else if (organizationNodes(ctx.homepage.html).some(n => typeof n.name === "string" && n.name.trim())) {
    issues.push({ severity: "warning", message: "Organization names were observed, but the site's Organization identity is uncertain", fix: "" });
  } else {
    issues.push({
      severity: "critical",
      message: "No Organization schema with a name property on homepage",
      fix: "Add Organization JSON-LD with your brand name, logo URL, and sameAs links to social profiles.",
    });
  }

  // 5. sameAs links (social profiles) (10 points)
  const sameAsCount = extractSameAsCount(jsonLdBlocks);
  if (sameAsCount >= 3) {
    score += 10;
    issues.push({ severity: "pass", message: `${sameAsCount} sameAs social profile links in Organization schema`, fix: "" });
  } else if (sameAsCount > 0) {
    score += sameAsCount * 3;
    issues.push({
      severity: "warning",
      message: `Only ${sameAsCount} sameAs link${sameAsCount === 1 ? "" : "s"} in Organization schema`,
      fix: "Add sameAs links to your Twitter/X, LinkedIn, GitHub, YouTube profiles. AI systems cross-reference these for entity confidence.",
    });
  } else {
    issues.push({
      severity: "warning",
      message: "No sameAs social profile links in Organization schema",
      fix: "Add sameAs links pointing to your social media profiles so AI systems can confidently identify your brand.",
    });
  }

  // 6. External knowledge signals (15 points) — async checks
  const [hasWikidata, hasCrunchbase] = await Promise.all([
    checkWikidata(ctx.domain),
    checkCrunchbase(ctx.domain),
  ]);

  if (hasWikidata) {
    score += 10;
    issues.push({ severity: "pass", message: "Brand found in Wikidata", fix: "" });
  } else {
    issues.push({
      severity: "warning",
      message: "No Wikidata entity found for this domain",
      fix: "Create a Wikidata entry for your company. It is a primary knowledge source for LLM entity resolution.",
    });
  }

  if (hasCrunchbase) {
    score += 5;
    issues.push({ severity: "pass", message: "Brand found on Crunchbase", fix: "" });
  } else {
    issues.push({
      severity: "warning",
      message: "No Crunchbase profile found for this domain",
      fix: "Create a Crunchbase profile - many AI systems use it as a company data source.",
    });
  }

  // 7. llms.txt brand mention (5 points)
  const llmsRes = await fetchText(`${ctx.baseUrl}/llms.txt`);
  if (llmsRes && llmsRes.status === 200 && !llmsRes.text.startsWith("<")) {
    if (!brand) {
      issues.push({ severity: "warning", message: "llms.txt brand presence not evaluated because identity is uncertain", fix: "" });
    } else if (mentionsBrand(llmsRes.text, brand)) {
      score += 5;
      issues.push({ severity: "pass", message: "Brand mentioned in llms.txt", fix: "" });
    } else {
      issues.push({
        severity: "warning",
        message: "llms.txt exists but doesn't mention the brand name",
        fix: "Start llms.txt with '# Brand Name' so AI crawlers can attribute the content.",
      });
    }
  }

  // 8. About/Contact page existence (5 points)
  const aboutUrls = ctx.sitemapUrls.filter(
    (u) => /\/(about|contact|company|team)/i.test(u)
  );
  if (aboutUrls.length > 0) {
    score += 5;
    issues.push({ severity: "pass", message: "About/Contact page found in sitemap", fix: "" });
  } else {
    // Check internal links
    const aboutLink = ctx.homepage.html.match(
      /<a[^>]+href\s*=\s*["'](\/[^"']*(about|contact|company|team)[^"']*)["']/i
    );
    if (aboutLink) {
      score += 5;
      issues.push({ severity: "pass", message: "About/Contact page linked from homepage", fix: "" });
    } else {
      issues.push({
        severity: "warning",
        message: "No About or Contact page found in sitemap or homepage links",
        fix: "Create an /about page with company description. AI systems look for these pages to verify entity identity.",
      });
    }
  }

  return finalize("AI visibility", "ai-visibility", score, issues);
}
