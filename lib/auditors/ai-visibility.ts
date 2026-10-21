import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { fetchText } from "../http";
import { metadataValues, titleValues, inferBrandIdentity, mentionsBrand, organizationNodes, siteOrganizationNodes } from "./brand-identity";
import { finalize, failCategory, pageEvidence } from "./util";
import { staticElements } from "./static-elements";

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
  return titleValues(html).some(title => mentionsBrand(title, brand));
}

function checkBrandInMeta(html: string, brand: string): boolean {
  return metadataValues(html, 'name', 'description').some(text => mentionsBrand(text, brand));
}

function checkBrandInH1(html: string, brand: string): boolean {
  return staticElements(html, "h1").some(node => mentionsBrand(node.text, brand));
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
  const missingTitles = pages.filter(p => !titleValues(p.html).some(Boolean)).length;
  if (missingTitles) issues.push({ severity: "critical", message: `Missing <title> on ${missingTitles}/${pages.length} pages`, evidence: pageEvidence(ctx, "title-absent", pages.filter(p => !titleValues(p.html).some(Boolean))), fix: "Add a descriptive, nonempty title to each page." });
  if (!brand) issues.push({ severity: "warning", message: `Brand identity is uncertain: ${identity.reason} Brand-presence checks were not evaluated.`, fix: "" });
  else issues.push({ severity: "warning", optional:true, message: `Observed self-declared brand identity "${brand}" from ${identity.sources.join(" and ")}; ownership and applicability are unverified`, fix: "" });

  if (brand) {

  // 1. Brand name in title tags (25 points)
  const titleHits = pages.filter((p) => checkBrandInTitle(p.html, brand)).length;
  const titleRatio = titleHits / pages.length;
  score += Math.round(titleRatio * 25);
  if (titleRatio < 0.5) {
    issues.push({
      severity: "warning",
      optional: true,
      message: `Brand name "${brand}" appears in ${titleHits}/${pages.length} page titles`,
      fix: "Review descriptive page titles for reader clarity. Exact self-declared brand substring omission is not a critical attribution defect or evidence of lost AI citations.",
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
      message: `Optional brand signal: Brand name missing from ${pages.length - metaHits}/${pages.length} meta descriptions`,
      optional: true,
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
  const orgName = identity.organizationName;
  if (orgName) {
    score += 10;
    issues.push({ severity: "pass", message: `Organization schema with name "${orgName}" found`, fix: "" });
  } else if (organizationNodes(ctx.homepage.html).some(n => typeof n.name === "string" && n.name.trim())) {
    issues.push({ severity: "warning", message: "Organization names were observed, but the site's Organization identity is uncertain", fix: "" });
  } else {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No Organization schema with a name property on sampled homepage; entity applicability is unverified",
      fix: "Consider organizational structured data only for a real applicable entity with accurate identifiers. Illustrative sites, documentation indexes and personal pages do not establish a company or social-profile requirement.",
    });
  }

  // 5. sameAs links (social profiles) (10 points)
  const sameAsCount = new Set(siteOrganizationNodes(ctx).flatMap(n => (Array.isArray(n.sameAs) ? n.sameAs : [n.sameAs]).filter((u): u is string => typeof u === "string" && /^https?:\/\//i.test(u)))).size;
  if (sameAsCount >= 3) {
    score += 10;
    issues.push({ severity: "pass", message: `${sameAsCount} declared sameAs identifier URLs in site-associated Organization schema; identity and destinations are unverified`, fix: "" });
  } else if (sameAsCount > 0) {
    score += sameAsCount * 3;
    issues.push({
      severity: "warning",
      optional: true,
      message: `${sameAsCount} declared sameAs identifier URL${sameAsCount === 1 ? "" : "s"} observed in site-associated Organization schema; identity and destinations are unverified`,
      fix: "",
    });
  } else {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No sameAs identifier URLs observed in site-associated Organization schema; applicability is unverified",
      fix: "",
    });
  }

  // Lookup/notability are not established by domain search or a guessed profile slug.
  issues.push({severity:"warning",optional:true,message:"Wikidata and Crunchbase identity/notability are unverified; no absence inferred",fix:"Review verified entity/profile evidence and eligibility manually before proposing changes."});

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
        optional: true,
        fix: "Review the file's declared identity only where it accurately describes the actual site. Exact metadata-name omission does not establish an attribution defect or measured citation benefit.",
      });
    }
  }

  // 8. About/Contact page existence (5 points)
  const pageOrigin = new URL(ctx.homepage.url).origin;
  const aboutPattern = (value: string) => { try { const url = new URL(value, ctx.homepage!.url); return url.origin === pageOrigin && /\/(about|contact|company|team|help)(?:[-/]|$)/i.test(url.pathname); } catch { return false; } };
  const aboutUrls = ctx.sitemapUrls.filter(aboutPattern);
  if (aboutUrls.length > 0) {
    score += 5;
    issues.push({ severity: "pass", optional: true, message: "Same-origin About/Contact/help URL pattern observed in sitemap; fetched content and purpose are unverified", fix: "" });
  } else {
    // Check internal links
    const aboutLink = staticElements(ctx.homepage.html, "a").some(node => { const href = node.getAttribute("href"); return !!href && aboutPattern(href); });
    if (aboutLink) {
      score += 5;
      issues.push({ severity: "pass", message: "About/Contact/help URL pattern linked from sampled homepage; purpose and page content are unverified", fix: "" });
    } else {
      issues.push({
        severity: "warning",
        optional: true,
        message: "No About or Contact URL pattern observed in sampled/discovered URLs; site-wide absence and relevance are unverified",
        fix: "Review relevant identity/contact information for the actual site purpose. An illustrative domain, government service, portfolio or documentation project does not universally require a company-description page, and discovery is incomplete.",
      });
    }
  }

  return finalize("AI visibility", "ai-visibility", score, issues);
}
