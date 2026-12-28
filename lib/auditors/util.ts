import { CategoryResult, CrawlContext, Issue, PageData } from "../types";
import { createHash } from 'node:crypto';

/** Hash only actual evaluated text; time only from a matching existing panel receipt. */
export function pageEvidence(ctx: CrawlContext, rule: string, pages: PageData[]): NonNullable<Issue['evidence']> {
  return { rule, scope: 'sampled-static-html', confidence: 'observed', sources: pages.map(page => {
    const hash = createHash('sha256').update(page.html).digest('hex');
    const receipt = ctx.panel?.receipts.find(r => r.finalUrl === page.url && r.evaluatedTextSha256 === hash);
    return { url: page.url, evaluatedTextSha256: hash, status: page.status, ...(receipt && ctx.panel ? { observedAt: ctx.panel.finishedAt } : {}) };
  }) };
}
/** Severity, evidenced affected sample count, stable input order. Not calibrated goal fit or effort. */
export function compareIssues(a: Issue, b: Issue): number {
  return rank(a.severity) - rank(b.severity) || affected(b) - affected(a);
}
function affected(issue: Issue): number { return new Set(issue.evidence?.sources.map(s => s.url) ?? []).size; }
export function priorityFixes(categories: CategoryResult[]): { category: string; severity: Issue['severity']; message: string; fix: string }[] {
  return categories.flatMap(category => category.issues.filter(i => i.severity !== 'pass' && i.fix && !i.optional && (!i.outcome || i.outcome === 'Confirmed issue')).map(issue => ({ ...issue, category: category.name })))
    .sort(compareIssues).slice(0, 5).map(({ category, severity, message, fix }) => ({ category, severity, message, fix }));
}

export function finalize(
  name: string,
  key: string,
  score: number,
  issues: Issue[]
): CategoryResult {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const ranked = [...issues].sort(
    compareIssues
  );
  const topFixes = ranked
    .filter((i) => i.severity !== "pass" && i.fix && !i.optional)
    .slice(0, 3)
    .map((i) => i.fix);
  return { name, key, score: clamped, issues: ranked, topFixes };
}

function rank(s: Issue["severity"]): number {
  return s === "critical" ? 0 : s === "warning" ? 1 : 2;
}

export function failCategory(name: string, key: string, message: string, fix: string): CategoryResult {
  return finalize(name, key, 0, [{ severity: "critical", message, fix }]);
}

/** Bounded leading-document signal, not a MIME/browser verdict. Literal examples after prose/fences do not qualify. */
export function leadingHtmlDocument(text: string): boolean {
  // Never erase Markdown code indentation. Ambiguous representations fail closed.
  const leading = (value: string) => value.replace(/^(?:[ \t]*\r?\n)*/, '');
  let prefix = leading(text.slice(0, 4096).replace(/^\uFEFF/, ''));
  if (/^[ \t]/.test(prefix)) return false;
  // Only a bounded sequence of leading comments and an optional HTML doctype.
  for (let i = 0; i < 8 && prefix.startsWith('<!--'); i++) {
    const end = prefix.indexOf('-->');
    if (end < 0) return false;
    prefix = leading(prefix.slice(end + 3));
    if (/^[ \t]/.test(prefix)) return false;
  }
  prefix = prefix.replace(/^<!doctype\s+html(?:\s[^>]*)?>[ \t]*(?:\r?\n)?/i, '');
  return /^<html(?:\s[^>]*|)>/i.test(prefix);
}

/** Conservative index-entry subset: standalone/list inline links, optional colon summary.
 * Excludes prose, images, indented/fenced code and reference-style syntax. Not a general Markdown parser.
 * Caps scanned body/line sizes and entry count; balanced destination parentheses are supported to depth eight.
 */
export function markdownLinkEntries(text: string, baseUrl: string): string[] {
  const entries: string[] = [];
  // This is deliberately a fail-closed subset, not Markdown conformance. Comments,
  // indented code and list-contained fences still suppress actionable entries.
  // Blockquote paragraphs are tracked conservatively: unmarked lazy continuation
  // lines stay quoted until a blank or a supported interrupting top-level block.
  const bounded = text.slice(0, 262144);
  if (text.length > 262144 || bounded.includes('<!--') || bounded.split(/\r?\n/).some(line =>
    /^(?: {4}|\t)/.test(line) || /^ {0,3}(?:[-+*]|\d{1,9}[.)])\s+.*(?:`{3}|~{3})/.test(line))) return [];
  let fence: { marker: string; length: number } | undefined;
  let quotedParagraph = false;
  for (const line of text.slice(0, 262144).split(/\r?\n/).slice(0, 4096)) {
    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence.marker && close[1].length >= fence.length) fence = undefined;
      continue;
    }
    if (!line.trim()) { quotedParagraph = false; continue; }
    if (/^ {0,3}>/.test(line)) { quotedParagraph = true; continue; }
    // An independent top-level fence interrupts a quoted paragraph. Admit it
    // before lazy-continuation suppression, so its literals and closing marker
    // cannot become actionable entries or a second, spurious opening fence.
    const open = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open) {
      quotedParagraph = false;
      fence = { marker: open[1][0], length: open[1].length };
      continue;
    }
    if (quotedParagraph) {
      // ATX headings and nonempty bullet/ordered list items interrupt a paragraph.
      // A standalone link does not, even if it resembles this index-entry subset.
      const interrupts = /^ {0,3}#{1,6}(?:\s|$)/.test(line) ||
        /^ {0,3}[-+*]\s+\S/.test(line) || /^ {0,3}1[.)]\s+\S/.test(line);
      if (!interrupts) continue;
      quotedParagraph = false;
    }
    if (line.length > 4096 || /^(?: {4}|\t)/.test(line)) continue;
    const entry = line.replace(/^ {0,3}(?:(?:[-+*]|\d{1,9}[.)])\s+)?/, '');
    const label = entry.match(/^\[[^\]\r\n]{1,512}\]\(/);
    if (!label) continue;
    let pos = label[0].length;
    let destination = '';
    if (entry[pos] === '<') {
      const end = entry.indexOf('>', pos + 1);
      if (end < 0) continue;
      destination = entry.slice(pos + 1, end); pos = end + 1;
    } else {
      const start = pos;
      let depth = 0;
      while (pos < entry.length) {
        const char = entry[pos];
        if (/\s/.test(char) || (char === ')' && depth === 0)) break;
        if (char === '(') { depth++; if (depth > 8) break; }
        if (char === ')') depth--;
        pos++;
      }
      if (depth !== 0) continue;
      destination = entry.slice(start, pos);
    }
    // Support a bounded optional quoted title, but no inline prose posing as an entry.
    const tail = entry.slice(pos);
    if (!/^\s*(?:"[^"\r\n]*"\s*|'[^'\r\n]*'\s*)?\)(?:\s*:\s*[^\r\n]*)?\s*$/.test(tail)) continue;
    if (!destination || /[\s\\<>]/.test(destination)) continue;
    try {
      const url = new URL(destination, baseUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      entries.push(url.href);
      if (entries.length >= 256) break;
    } catch { /* Unsupported/unparseable destinations remain unchecked, not fabricated links. */ }
  }
  return entries;
}
