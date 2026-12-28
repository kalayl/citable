import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { matchAll, stripTags, fetchText } from "../http";
import { finalize, failCategory, pageEvidence } from "./util";
import { metadataValues } from "./brand-identity";
import { staticElements, jsonLdBlocks } from "./static-elements";

/**
 * Content patterns auditor. Observed static patterns, not demonstrated
 * content gaps or AI citation potential. Checks:
 *
 * 1. Thin content pages (<500 words of static text)
 * 2. Missing question-based content (FAQ sections, Q&A format)
 * 3. No blog/docs/pricing pages detectable
 * 4. Missing meta descriptions on key pages
 * 5. Content structure gaps (no H2 hierarchy on content pages)
 * 6. Competitor sitemap comparison (if competitor URL provided via ctx)
 */

const MIN_CONTENT_WORDS = 500;
const KEY_PAGE_PATTERNS = [
  { pattern: /\/(blog|news|articles?|posts?)\b/i, label: "blog" },
  { pattern: /\/(docs?|documentation|reference|guides?)\b/i, label: "docs" },
  { pattern: /\/(pricing|plans)\b/i, label: "pricing" },
  { pattern: /\/(about|company|team)\b/i, label: "about" },
  { pattern: /\/(faq|help|support)\b/i, label: "FAQ" },
];

function wordCount(html: string): number {
  const text = stripTags(html);
  return text.split(/\s+/).filter(Boolean).length;
}

function hasFaqContent(html: string): boolean {
  // Check for FAQ-style content: Q&A patterns, FAQPage schema, or accordion sections
  const hasFaqSchema = jsonLdBlocks(html).some(block => { try { const value: unknown = JSON.parse(block); const walk = (node: unknown): boolean => Array.isArray(node) ? node.some(walk) : !!node && typeof node === "object" && ([(node as Record<string,unknown>)["@type"]].flat().includes("FAQPage") || Object.entries(node).some(([field, child]) => field !== "@context" && walk(child))); return walk(value); } catch { return false; } });
  const hasQaPattern = staticElements(html, "h2,h3").some(node => node.text.includes("?"));
  const hasFaqClass = staticElements(html, "[class]").some(node => /faq/i.test(node.getAttribute("class") ?? ""));
  return hasFaqSchema || hasQaPattern || hasFaqClass;
}

function extractMetaDescription(html: string): string | null {
  return metadataValues(html, 'name', 'description').find(value => value.trim()) ?? null;
}

async function fetchCompetitorSitemap(baseUrl: string): Promise<string[]> {
  const res = await fetchText(`${baseUrl}/sitemap.xml`, 8000);
  if (!res || res.status !== 200 || !res.text.includes("<")) return [];
  return matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi, res.text)
    .map((m) => m[1])
    .filter((u) => /^https?:\/\//.test(u) && !u.endsWith(".xml"));
}

export async function auditContentGaps(ctx: CrawlContext): Promise<CategoryResult> {
  if (!ctx.homepage) {
    return failCategory(
      "Content gaps",
      "content-gaps",
      "Could not fetch homepage",
      "Make sure your homepage is reachable."
    );
  }

  const issues: Issue[] = [];
  let score = 100;
  const pages: PageData[] = [ctx.homepage, ...ctx.samplePages];

  // 1. Thin content detection (25 points)
  const thinPages = pages.filter((p) => wordCount(p.html) < MIN_CONTENT_WORDS);
  const thinRatio = thinPages.length / pages.length;
  if (thinRatio > 0.5) {
    // Word count does not establish purpose failure; no deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: `${thinPages.length}/${pages.length} sampled pages have under ${MIN_CONTENT_WORDS} words of static text`,
      fix: "Review whether the sampled static text answers the page purpose. Word count alone does not establish insufficient quality or AI citation probability; short utility, product and documentation pages can be appropriate.",
    });
  } else if (thinPages.length > 0) {
    // Short sampled pages may be appropriate; no deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: `${thinPages.length}/${pages.length} sampled pages have under ${MIN_CONTENT_WORDS} words of static text`,
      fix: "Review content against each page purpose; do not pad short pages to a universal word target.",
    });
  } else {
    issues.push({ severity: "pass", message: `All sampled pages have ${MIN_CONTENT_WORDS}+ words`, fix: "" });
  }

  // 2. FAQ / Q&A content (15 points)
  const faqPages = pages.filter((p) => hasFaqContent(p.html));
  if (faqPages.length === 0) {
    // FAQ applicability is unknown; no deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: "No FAQ or Q&A format content detected on sampled pages",
      fix: "Consider Q&A only where users have relevant questions. The sampled format does not establish an AI citation advantage or require an FAQ on every site.",
    });
  } else {
    issues.push({ severity: "pass", optional: true, message: `Question-heading, FAQ-class or FAQPage marker observed on ${faqPages.length}/${pages.length} sampled pages; actual Q&A content and quality are unverified`, fix: "" });
  }

  // 3. Key page types present (25 points)
  const allUrls = [ctx.homepage.url, ...ctx.samplePages.map((p) => p.url), ...ctx.sitemapUrls];
  const foundTypes = new Set<string>();
  for (const url of allUrls) {
    for (const { pattern, label } of KEY_PAGE_PATTERNS) {
      if (pattern.test(url)) foundTypes.add(label);
    }
  }
  // Also check homepage for links to these pages
  const homeLinks = matchAll(/<a[^>]+href\s*=\s*["']([^"'#]+)["']/gi, ctx.homepage.html)
    .map((m) => m[1]);
  for (const link of homeLinks) {
    for (const { pattern, label } of KEY_PAGE_PATTERNS) {
      if (pattern.test(link)) foundTypes.add(label);
    }
  }

  const missingTypes = KEY_PAGE_PATTERNS.filter((k) => !foundTypes.has(k.label));
  const foundCount = KEY_PAGE_PATTERNS.length - missingTypes.length;
  // Missing URL patterns do not establish applicable page requirements.

  if (missingTypes.length > 0) {
    const labels = missingTypes.map((m) => m.label);
    const severity = labels.includes("docs") || labels.includes("pricing") ? "warning" : "warning";
    issues.push({
      severity,
      optional: true,
      message: `Page-type URL patterns not observed in sampled/discovered URLs: ${labels.join(", ")}; site-wide absence and relevance are unverified`,
      fix: "Review which page types fit this site and its audience. Pricing/docs/blog are not universal requirements for government, editorial, illustrative or free service sites; discovery can be incomplete.",
    });
  } else {
    issues.push({ severity: "pass", message: "All configured page-type URL patterns observed (blog, docs, pricing, about, FAQ); content adequacy unverified", fix: "" });
  }

  // 4. Meta descriptions on key pages (15 points)
  const pagesWithoutMeta = pages.filter((p) => !extractMetaDescription(p.html));
  const metaRatio = 1 - pagesWithoutMeta.length / pages.length;
  score += Math.round(metaRatio * 15) - 15;

  if (pagesWithoutMeta.length > pages.length / 2) {
    issues.push({
      severity: "warning", optional: true,
      message: `${pagesWithoutMeta.length}/${pages.length} sampled pages have no meta description`,
      evidence: pageEvidence(ctx, "meta-description-absent", pagesWithoutMeta),
      fix: "Review descriptive metadata where it helps users understand indexable pages. No AI citation outcome is established by this sampled metadata check.",
    });
  } else if (pagesWithoutMeta.length > 0) {
    issues.push({
      severity: "warning", optional: true,
      message: `${pagesWithoutMeta.length}/${pages.length} pages missing meta descriptions`,
      evidence: pageEvidence(ctx, "meta-description-absent", pagesWithoutMeta),
      fix: "Review whether a description serves the affected page\'s purpose before changing metadata; absence alone does not establish a required fix.",
    });
  } else {
    issues.push({ severity: "pass", message: "All sampled pages have meta descriptions", fix: "" });
  }

  // 5. Content structure (H2 hierarchy) (10 points)
  const pagesWithoutH2 = pages.filter((p) => {
    const h2Count = matchAll(/<h2[^>]*>/gi, p.html).length;
    return h2Count === 0 && wordCount(p.html) > 300;
  });
  if (pagesWithoutH2.length > 0) {
    // Unknown heading applicability is not a confirmed deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: `${pagesWithoutH2.length} sampled page${pagesWithoutH2.length > 1 ? "s" : ""} with 300+ words but no H2 subheadings`,
      fix: "Review navigation and heading structure against page purpose before changing it. Missing H2 alone does not establish an unstructured page or reduced AI citations.",
    });
  } else {
    const eligible = pages.filter(p=>wordCount(p.html)>300);
    issues.push({ severity: eligible.length?"pass":"warning", ...(eligible.length?{}:{optional:true}), message: eligible.length?"H2 observed on sampled pages with over 300 static words; structure quality unverified":"No sampled page with over 300 static words eligible for the H2 check; structure unverified", fix: "" });
  }

  // 6. Homepage content depth (10 points)
  const homeWords = wordCount(ctx.homepage.html);
  if (homeWords < 300) {
    // Homepage length alone does not establish a defect.
    issues.push({
      severity: "warning",
      optional: true,
      message: `Homepage has ~${homeWords} words of static content; adequacy unverified`,
      fix: "Review whether this homepage serves its stated purpose; short illustrative, navigation and utility pages need not be expanded to a universal word count.",
    });
  } else if (homeWords < 600) {
    // Homepage length alone does not establish a defect.
    issues.push({
      severity: "warning",
      optional: true,
      message: `Homepage has ~${homeWords} words of static content; adequacy unverified`,
      fix: "Review clarity and usefulness for this page purpose; word count alone does not warrant padding or establish citation likelihood.",
    });
  } else {
    issues.push({ severity: "pass", message: `Homepage has ${homeWords}+ words`, fix: "" });
  }

  return finalize("Content gaps", "content-gaps", score, issues);
}
