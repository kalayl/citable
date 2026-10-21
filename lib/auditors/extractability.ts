import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { matchAll, stripTags } from "../http";
import { finalize, failCategory, pageEvidence } from "./util";
import { staticElements } from "./static-elements";

const QUESTION_WORDS = /^(what|why|how|when|where|who|which|can|should|is|are|do|does|will)\b/i;

export async function auditExtractability(ctx: CrawlContext): Promise<CategoryResult> {
  if (!ctx.homepage) {
    return failCategory(
      "Content extractability",
      "extractability",
      "Could not fetch homepage",
      "Make sure the homepage is reachable."
    );
  }
  const issues: Issue[] = [];
  let score = 100;
  const pages: PageData[] = [ctx.homepage, ...ctx.samplePages];

  let totalH2 = 0;
  let questionH2 = 0;
  let tldrPages = 0;
  const paragraphs: { page: PageData; words: number | null }[] = [];
  let noH1 = 0;

  for (const p of pages) {
    const h2s = matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, p.html).map((m) => stripTags(m[1]));
    totalH2 += h2s.length;
    questionH2 += h2s.filter((h) => QUESTION_WORDS.test(h.trim()) || h.includes("?")).length;

    const body = stripTags(p.html);
    if (/\b(tl;?dr|key takeaways|in short)\b|\bsummary\s*:/i.test(body)) {
      tldrPages++;
    }

    const firstP = staticElements(p.html, 'p').map(node => node.text.trim()).find(Boolean);
    paragraphs.push({ page: p, words: firstP ? firstP.split(/\s+/).length : null });
    if (!staticElements(p.html, 'h1').length) noH1++;
  }

  // Question-based H2s
  if (totalH2 === 0) {
    // Unknown heading applicability is not a confirmed defect deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: "No H2 headings found on sampled pages; relevance depends on page purpose",
      fix: "Review whether substantive content needs section headings. Navigation, utility and short pages do not universally need H2 headings; no AI quotation outcome was measured.",
    });
  } else {
    const ratio = questionH2 / totalH2;
    if (ratio < 0.1) {
      // Question format does not establish quality or citation advantage.
      issues.push({
        severity: "warning",
        optional: true,
        message: `Only ${questionH2}/${totalH2} H2s are question-based; format adequacy is unverified`,
        fix: "Use question headings only where they reflect relevant user questions. Do not rewrite descriptive headings to satisfy a universal format or infer a measured citation advantage.",
      });
    } else {
      issues.push({ severity: "pass", message: `${questionH2}/${totalH2} H2s are question-based`, fix: "" });
    }
  }

  // TL;DR blocks
  if (tldrPages === 0) {
    // Missing summary is not a universal defect.
    issues.push({
      severity: "warning",
      optional: true,
      message: "No TL;DR / key-takeaways blocks found on sampled pages; applicability is unverified",
      fix: "Consider an accurate summary for genuinely long substantive content where useful to readers. No preferential AI quotation or citation benefit was measured.",
    });
  } else {
    issues.push({ severity: "pass", optional: true, message: `Summary-like visible text observed on ${tldrPages}/${pages.length} pages; block semantics and quality are unverified`, fix: "" });
  }

  // First parser-observed paragraph is not necessarily an opening paragraph.
  for (const { page, words } of paragraphs) issues.push({ severity: 'warning', optional: true,
    message: words === null ? 'No eligible static paragraph observed; opening content and adequacy are unknown' : `First parser-observed paragraph has ${words} words; location as an opener and adequacy are unverified`,
    evidence: pageEvidence(ctx, 'first-static-paragraph-length', [page]), fix: '' });

  // H1 presence
  if (noH1 > 0) {
    // Heading need is purpose-dependent, not a defect deduction.
    issues.push({
      severity: "warning", optional: true,
      message: `${noH1}/${pages.length} sampled pages have no H1`,
      fix: "Review descriptive main headings where they help readers understand the page purpose. This sampled absence does not establish a universal one-H1 requirement or measured AI extraction outcome.",
    });
  } else {
    issues.push({ severity: "pass", message: "All sampled pages have an H1", fix: "" });
  }

  // Content volume check (JS-only shells)
  const homeText = stripTags(ctx.homepage.html);
  if (homeText.length < 400) {
    // Text length alone cannot identify a JS shell or content failure.
    issues.push({
      severity: "warning",
      optional: true,
      message: `Homepage has approximately ${homeText.length} characters of sampled static text; rendering completeness and adequacy are unverified`,
      fix: "Compare static and rendered content only if the page purpose suggests missing content. Short illustrative and utility pages can be complete; length alone does not establish a JS shell or require server-rendering.",
    });
  }

  return finalize("Content extractability", "extractability", score, issues);
}
