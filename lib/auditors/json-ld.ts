import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { jsonLdBlocks } from "./static-elements";
import { finalize, failCategory, pageEvidence } from "./util";
import { ORGANIZATION_TYPES } from "./brand-identity";

function extractTypes(html: string): { types: string[]; invalidBlocks: number; blocks: number } {
  const blocks = jsonLdBlocks(html);
  const types: string[] = [];
  let invalidBlocks = 0;
  for (const b of blocks) {
    try {
      const parsed = JSON.parse(b);
      function walk(value:unknown){if(Array.isArray(value)){value.forEach(walk);return;}if(!value||typeof value!=="object")return;const node=value as Record<string,unknown>;const t=node["@type"];if(typeof t==="string")types.push(t);else if(Array.isArray(t))types.push(...t.filter((x):x is string=>typeof x==="string"));for(const [field,child]of Object.entries(node))if(field!=="@context"&&child&&typeof child==="object")walk(child);}
      walk(parsed);
    } catch {
      invalidBlocks++;
    }
  }
  return { types, invalidBlocks, blocks: blocks.length };
}

export async function auditJsonLd(ctx: CrawlContext): Promise<CategoryResult> {
  if (!ctx.homepage) {
    return failCategory(
      "JSON-LD for AI extraction",
      "json-ld",
      "Could not fetch homepage to inspect structured data",
      "Make sure your homepage is reachable and returns HTML."
    );
  }

  const issues: Issue[] = [];
  let score = 0;

  const pages: PageData[] = [ctx.homepage, ...ctx.samplePages];
  const allTypes = new Set<string>();
  let invalid = 0;
  let pagesWithLd = 0;
  const invalidPages: PageData[] = [];
  for (const p of pages) {
    const { types, invalidBlocks, blocks } = extractTypes(p.html);
    if (blocks > 0) pagesWithLd++;
    if (invalidBlocks) invalidPages.push(p);
    types.forEach((t) => allTypes.add(t));
    invalid += invalidBlocks;
  }

  if (pagesWithLd === 0) {
    return finalize("JSON-LD for AI extraction", "json-ld", 100, [
      {
        severity: "warning", optional: true,
        message: `No JSON-LD structured data found across ${pages.length} crawled pages`,
        evidence: pageEvidence(ctx, "json-ld-block-absent", pages),
        fix: "Consider JSON-LD only for real applicable entities and matching visible content. Absence is an optional convention observation, not a universal defect or proof of lost citations.",
      },
    ]);
  }

  // Neutral for unresolved type applicability; malformed JSON remains a defect.
  score = 100;
  if (!allTypes.size && !invalid) issues.push({ severity: "warning", optional: true, message: "JSON-LD blocks are present and parse as JSON, but no type strings were observed; schema semantics and applicability are unverified", evidence: pageEvidence(ctx, "json-ld-typeless", pages), fix: "" });

  // Core types
  if ([...allTypes].some(type=>ORGANIZATION_TYPES.has(type))) {
    issues.push({ severity: "pass", message: "Organization type string observed in parsed JSON-LD; semantics and applicability are unverified", fix: "" });
  } else {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No Organization schema found on sampled pages; entity applicability is unverified",
      fix: "",
    });
  }
  if (allTypes.has("WebSite")) {
    issues.push({ severity: "pass", message: "WebSite type string observed in parsed JSON-LD; semantics and applicability are unverified", fix: "" });
  } else {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No WebSite schema found",
      fix: "",
    });
  }

  // Content types
  const contentTypes = ["FAQPage", "Article", "BlogPosting", "HowTo", "Product", "SoftwareApplication"];
  const present = contentTypes.filter((t) => allTypes.has(t));
  if (present.length === 0) {
    issues.push({
      severity: "warning",
      optional: true,
      message: "No content schemas (FAQPage, Article, HowTo, Product...) found on sampled pages",
      fix: "",
    });
  } else {
    issues.push({ severity: "pass", message: `Content type strings observed in parsed JSON-LD: ${present.join(", ")}; semantics and applicability are unverified`, fix: "" });
  }

  if (allTypes.has("BreadcrumbList")) {
    issues.push({ severity: "pass", message: "BreadcrumbList type string observed in parsed JSON-LD; semantics and applicability are unverified", fix: "" });
  }

  // Coverage across pages
  const coverage = pagesWithLd / pages.length;
  if (coverage < 0.5) {
    issues.push({
      severity: "warning",
      optional: true,
      message: `Only ${pagesWithLd}/${pages.length} sampled pages carry JSON-LD`,
      fix: "",
    });
  }

  if (invalid > 0) {
    score -= invalid * 10;
    issues.push({
      severity: "critical",
      message: `${invalid} JSON-LD block${invalid > 1 ? "s" : ""} failed to parse (invalid JSON)`,
      evidence: pageEvidence(ctx, "json-ld-invalid-json", invalidPages),
      fix: "Fix the malformed JSON in the affected sampled JSON-LD blocks; type presence does not establish semantic validity.",
    });
  }

  return finalize("JSON-LD for AI extraction", "json-ld", score, issues);
}
