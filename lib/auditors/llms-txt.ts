import { CategoryResult, CrawlContext, Issue } from "../types";
import { fetchText, headCheck } from "../http";
import { finalize, leadingHtmlDocument, markdownLinkEntries } from "./util";

export async function auditLlmsTxt(ctx: CrawlContext, read:typeof fetchText=fetchText, check:typeof headCheck=headCheck): Promise<CategoryResult> {
  const issues: Issue[] = [];
  let score = 100;

  const res = await read(`${ctx.baseUrl}/llms.txt`);
  if (!res || ![200,404,410].includes(res.status)) {
    return finalize("llms.txt", "llms-txt", 0, [{severity:"warning",optional:true,message:"/llms.txt could not be evaluated (transport, access or HTTP failure); absence is unverified",fix:"Check the actual HTTP/transport result before concluding the file is absent or proposing creation."}]);
  }
  if (res.status !== 200 || !res.text.trim()) {
    return finalize("llms.txt", "llms-txt", 100, [{ severity: "warning", optional: true,
      message: res.status === 200 ? "/llms.txt returned an empty body; voluntary convention applicability and consumer uptake are unverified" : `/llms.txt returned ${res.status}; voluntary convention applicability and consumer uptake are unverified`, fix: "" }]);
  }
  // Bounded leading-document signal only, not a response MIME or browser verdict.
  if (leadingHtmlDocument(res.text)) {
    return finalize("llms.txt", "llms-txt", 10, [
      {
        severity: "critical",
        message: "/llms.txt begins with HTML page document structure, consistent with an HTML fallback rather than a markdown index",
        fix: "Serve a proper plain-text/markdown llms.txt at /llms.txt instead of an HTML fallback page.",
      },
    ]);
  }

  issues.push({ severity: "pass", message: "llms.txt returned 200 without the bounded leading HTML document signal; content representation and consumer validity are unverified", fix: "" });

  // Only the bounded standalone/list Markdown entry subset is eligible for checks.
  const allUrls = markdownLinkEntries(res.text, res.finalUrl);
  let statusSamples: NonNullable<CategoryResult["statusSamples"]> = [];

  if (allUrls.length === 0) {
    // Voluntary index content purpose is unverified.
    issues.push({
      severity: "warning",
      optional: true,
      message: "llms.txt contains no HTTP(S) links in the bounded Markdown entry subset; prose, examples and unsupported syntax are not evaluated entries",
      fix: "",
    });
  } else {
    // Duplicates
    const seen = new Set<string>();
    const dups = new Set<string>();
    for (const u of allUrls) {
      const norm = u; // Keep exact path, query and trailing-slash semantics.
      if (seen.has(norm)) dups.add(norm);
      seen.add(norm);
    }
    if (dups.size > 0) {
      // Duplicate occurrences alone do not establish a defect.
      issues.push({
        severity: "warning",
        optional: true,
        message: `${dups.size} duplicate URL${dups.size > 1 ? "s" : ""} in llms.txt; intent and consumer impact are unverified`,
        fix: "",
      });
    } else {
      issues.push({ severity: "pass", message: "No duplicate entries", fix: "" });
    }

    // HEAD check a sample (max 8)
    const sample = [...seen].slice(0, 8);
    const statuses = await Promise.all(sample.map((u) => check(u)));
    const observedAt = new Date().toISOString();
    statusSamples = sample.map((url,i)=>({url,status:statuses[i]||null,outcome:statuses[i]===200?"ok":[404,410].includes(statuses[i])?"missing":statuses[i]>=300&&statuses[i]<400?"redirect":"unknown"}));
    const evidence = (urls: string[], confidence: "observed"|"unknown"): NonNullable<Issue["evidence"]> => ({rule:"llms-txt-entry-status",scope:"bounded-url-status",confidence,sources:statusSamples.filter(s=>urls.includes(s.url)).map(({url,status})=>({url,status,observedAt}))});
    const broken = sample.filter((_, i) => statuses[i] === 404 || statuses[i] === 410);
    const redirects = sample.filter((_, i) => statuses[i] >= 300 && statuses[i] < 400);
    if (broken.length > 0) {
      score -= Math.min(40, broken.length * 10);
      issues.push({
        severity: "critical",
        message: `${broken.length} of ${sample.length} sampled llms.txt URLs returned 404/410`,
        evidence: evidence(broken, "observed"),
        fix: "Review the affected sampled Markdown entries and their exact checked URLs that returned 404/410 before updating destinations; an intentional retired endpoint can be valid documentation.",
      });
    }
    if (redirects.length > 0) {
      score -= Math.min(15, redirects.length * 5);
      issues.push({
        severity: "warning",
        message: `${redirects.length} sampled llms.txt URLs redirect instead of resolving directly`,
        evidence: evidence(redirects, "observed"),
        fix: "Point llms.txt entries at final URLs, not redirects.",
      });
    }
    const unknown = statuses.filter(status=>status !== 200 && status !== 404 && status !== 410 && !(status >= 300 && status < 400));
    // Unknown transport/access is not a broken-link deduction.
    if (unknown.length) issues.push({severity:'warning',optional:true,message:`${unknown.length}/${sample.length} sampled llms.txt URL statuses are access/HTTP/transport failures; success and broken-link absence are unverified`,evidence:evidence(sample.filter((_,i)=>unknown.includes(statuses[i])), 'unknown'),fix:'Inspect access/status evidence before changing links.'});
    if (statuses.every(status=>status===200)) {
      issues.push({ severity: "pass", message: `Sampled URLs (${sample.length}) all resolve with 200 status; content and consumer validity are unverified`, evidence: evidence(sample,"observed"), fix: "" });
    }
  }

  // Claimed counts accuracy, e.g. "42 pages"
  const countClaim = res.text.match(/(\d+)\s+(pages|posts|articles|docs|entries)/i);
  if (countClaim) {
    const claimed = parseInt(countClaim[1], 10);
    if (allUrls.length > 0 && Math.abs(claimed - allUrls.length) > Math.max(3, claimed * 0.2)) {
      issues.push({
        severity: "warning", optional: true,
        message: `llms.txt text mentions ${claimed} ${countClaim[2]} and contains ${allUrls.length} URL occurrences; count scope and entry mapping are unverified`,
        fix: "",
      });
    }
  }

  // Structure: has a title heading?
  if (!/^#\s+.+/m.test(res.text)) {
    // Optional format convention, not a proven defect.
    issues.push({
      severity: "warning",
      optional: true,
      message: "llms.txt has no top-level # heading; voluntary format applicability is unverified",
      fix: "",
    });
  }

  return { ...finalize("llms.txt", "llms-txt", score, issues), statusSamples };
}
