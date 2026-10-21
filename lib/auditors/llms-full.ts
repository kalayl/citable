import { CategoryResult, CrawlContext, Issue } from "../types";
import { fetchText, matchAll } from "../http";
import { finalize, leadingHtmlDocument } from "./util";

export async function auditLlmsFull(ctx: CrawlContext, read:typeof fetchText=fetchText): Promise<CategoryResult> {
  const issues: Issue[] = [];
  let score = 100;

  const res = await read(`${ctx.baseUrl}/llms-full.txt`, 8000);
  if (!res || ![200,404,410].includes(res.status)) {
    return finalize("llms-full.txt", "llms-full", 0, [{severity:"warning",optional:true,message:"/llms-full.txt could not be evaluated (transport, access or HTTP failure); absence is unverified",fix:"Check the actual HTTP/transport result before concluding the file is absent or proposing creation."}]);
  }
  if (res.status !== 200 || !res.text.trim()) {
    return finalize("llms-full.txt", "llms-full", 100, [{ severity: "warning", optional: true,
      message: res.status === 200 ? "/llms-full.txt returned an empty body; voluntary convention applicability and consumer uptake are unverified" : `/llms-full.txt returned ${res.status}; voluntary convention applicability and consumer uptake are unverified`, fix: "" }]);
  }
  if (leadingHtmlDocument(res.text)) {
    return finalize("llms-full.txt", "llms-full", 10, [
      {
        severity: "critical",
        message: "/llms-full.txt begins with HTML document structure, consistent with an HTML fallback rather than markdown content",
        fix: "Serve plain-text/markdown content at /llms-full.txt instead of an HTML fallback.",
      },
    ]);
  }
  issues.push({ severity: "pass", message: "llms-full.txt exists", fix: "" });

  // Count entries (H1/H2 sections or URL lines)
  const headings = matchAll(/^#{1,2}\s+(.+)$/gm, res.text).map((m) => m[1].trim());
  const entryCount = headings.length;

  if (ctx.sitemapUrls.length > 0 && entryCount > 0) {
    issues.push({severity:"warning",optional:true,message:`${entryCount} headings observed; page-content coverage is unknown without URL/content mapping`,fix:"Review explicit source URL and content mappings before alleging a coverage gap."});
  } else if (entryCount === 0) {
    // Heading format is optional; consumer requirements unverified.
    issues.push({
      severity: "warning",
      optional: true,
      message: "llms-full.txt has no markdown section headings; consumer requirements and content mapping are unverified",
      fix: "",
    });
  }

  // Name quality: "CODE: CODE" duplicate-name pattern
  const dupNames = headings.filter((h) => {
    const m = h.match(/^([^:]{2,40}):\s*(.+)$/);
    return m && m[1].trim().toLowerCase() === m[2].trim().toLowerCase();
  });
  if (dupNames.length > 0) {
    // Textual repetition is not confirmed export corruption.
    issues.push({
      severity: "warning",
      optional: true,
      message: `${dupNames.length} section titles have repeated name patterns (e.g. "${dupNames[0]}"); source/export correctness is unverified`,
      fix: "",
    });
  }

  // Currency / encoding issues (mojibake)
  const mojibake = matchAll(/Â£|â‚¬|â€™|â€œ|Ã©/g, res.text);
  if (mojibake.length > 3) {
    // Pattern only, not source-confirmed encoding corruption.
    issues.push({
      severity: "warning",
      optional: true,
      message: `Possible encoding-like text patterns observed (${mojibake.length} occurrences, e.g. "${mojibake[0][0]}"); intentional examples and corruption are unverified`,
      fix: "",
    });
  } else {
    issues.push({ severity: "pass", optional: true, message: "No configured encoding-like text patterns observed; encoding correctness is unverified", fix: "" });
  }

  return finalize("llms-full.txt", "llms-full", score, issues);
}
