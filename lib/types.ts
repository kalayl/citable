export type Severity = "critical" | "warning" | "pass";

export interface Issue {
  severity: Severity;
  message: string;
  fix: string;
  locked?: boolean; // API-gated fix instructions remain redacted.
  codeExample?: string;
  before?: string;
  after?: string;
  optional?: boolean; // Advisory signal, not a confirmed defect or priority fix.
  outcome?: import("./audit-measurement").Outcome;
  evidence?: {
    rule: string;
    scope: 'sampled-static-html' | 'bounded-url-status';
    confidence: 'observed' | 'unknown';
    sources: { url: string; evaluatedTextSha256?: string; observedAt?: string; status?: number | null }[];
  };
}

export interface CategoryResult {
  measurement?: { observations: import("./audit-measurement").MeasurementObservation[] };
  name: string;
  key: string;
  score: number; // 0-100
  issues: Issue[];
  topFixes: string[];
  statusSamples?: {url:string;status:number|null;outcome:'ok'|'missing'|'redirect'|'unknown'}[];
}

export interface AuditResult {
  measurement?: import("./audit-measurement").PublicMeasurement;
  legacyScore?: { experimental: true; certification: false; riskIndicator: false; calculation: string; weights: Record<string, number>; limitations: string[] };
  trackingEvidence?: {version:'native-inputs-v1';receipts:import('./audit-inputs').InputReceipt[];checks:import('./audit-checks').AtomicCheck[];limitations:string[]};
  /** Plain answer shown to visitors. Absent on results saved before it existed. */
  verdict?: import('./verdict').Verdict;
  domain: string;
  url: string;
  overallScore: number;
  categories: CategoryResult[];
  topFixes: { category: string; severity: Severity; message: string; fix: string }[];
  crawledAt: string;
  pagesCrawled: number;
  locked?: boolean;
  pricing?: unknown;
  methodology?: {
    version: string;
    sourceVersion: string | null;
    kind: "heuristic-readiness";
    pageUrls: string[];
    panel?: import('./audit-panel').AuditPanel;
    brandIdentity: { name: string | null; sources: string[]; reason: string };
    limitations: string[];
  };
}

/** Shared crawl context passed to every auditor so pages are fetched once. */
export interface CrawlContext {
  baseUrl: string; // normalized origin, e.g. https://example.com
  domain: string;
  homepage: PageData | null;
  homepageFailure?: import('./audit-failure').FetchFailure;
  samplePages: PageData[]; // up to 9 additional pages
  sitemapUrls: string[];
  panel?: import('./audit-panel').AuditPanel;
}

export interface PageData {
  url: string;
  status: number;
  html: string;
  /** X-Robots-Tag headers, one entry per header. */
  robotsTags?: string[];
}
