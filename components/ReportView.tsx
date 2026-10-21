"use client";

import { useEffect, useState } from "react";
import OwnedTracking from './OwnedTracking';

type Severity = "critical" | "warning" | "pass";
type Issue = { severity: Severity; message: string; fix: string };
type Category = {
  name: string;
  key: string;
  score: number;
  issues: Issue[];
  topFixes: string[];
};
type Audit = {
  domain: string;
  url: string;
  overallScore: number;
  categories: Category[];
  topFixes: { category: string; severity: Severity; message: string; fix: string }[];
  crawledAt: string;
  pagesCrawled: number;
  methodology?:import("@/lib/types").AuditResult["methodology"];
};

function scoreColor(score: number) {
  if (score >= 80) return "text-emerald-600";
  if (score >= 60) return "text-amber-600";
  return "text-red-600";
}
function barColor(score: number) {
  if (score >= 80) return "bg-emerald-600";
  if (score >= 60) return "bg-amber-400";
  return "bg-red-500";
}
function label(score: number) {
  if (score >= 80) return "strong";
  if (score >= 60) return "needs work";
  return "at risk";
}

function SeverityBadge({ s }: { s: Severity }) {
  if (s === "critical")
    return (
      <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-600">
        Critical
      </span>
    );
  if (s === "warning")
    return (
      <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-600">
        Warning
      </span>
    );
  return (
    <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-600">
      Pass
    </span>
  );
}

type Repo = { fullName: string; url: string };
type HistoryPoint = { overallScore: number; createdAt: string };

function ScoreHistory({ points }: { points: HistoryPoint[] }) {
  const delta = points[points.length - 1].overallScore - points[0].overallScore;
  return <section className="score-history"><h2 className="text-lg font-semibold">Score history</h2>
    <p className="mt-2 text-sm text-gray-600">{delta > 0 ? "+" : ""}{delta} points from the first to the latest audit shown. Exploratory history only: method and page-panel equivalence are not established. Readiness scores, not measured citations.</p>
    <table><thead><tr><th scope="col">Audit time</th><th scope="col">Score / 100</th></tr></thead><tbody>
      {points.map((point, i) => <tr key={`${point.createdAt}-${i}`}><td>{new Date(point.createdAt).toLocaleString()}</td><td>{point.overallScore}</td></tr>)}
    </tbody></table>
  </section>;
}
type FixState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; prUrl: string }
  | { status: "error"; message: string };

const FIXABLE_KEYS = [
  "llms-txt",
  "robots",
  "json-ld",
  "sitemap",
  "canonicals",
  "og-cards",
];
const REPO_STORAGE_KEY = "llmscore:selected-repo";

function FixSection({ audit, github }: { audit: Audit; github: { connected: boolean; repos: Repo[] } }) {
  const [repo, setRepo] = useState("");
  const [state, setState] = useState<FixState>({ status: "idle" });

  const fixableCategories = audit.categories.filter(
    (c) =>
      FIXABLE_KEYS.includes(c.key) &&
      c.score < 100 &&
      c.issues.some((i) => i.severity !== "pass"),
  );

  useEffect(() => {
    if (github.repos.length === 0) return;
    const saved =
      typeof window !== "undefined" ? localStorage.getItem(REPO_STORAGE_KEY) : null;
    if (saved && github.repos.some((r) => r.fullName === saved)) {
      setRepo(saved);
    } else {
      setRepo(github.repos[0].fullName);
    }
  }, [github.repos]);

  function selectRepo(value: string) {
    setRepo(value);
    try {
      localStorage.setItem(REPO_STORAGE_KEY, value);
    } catch {
      // ignore storage errors
    }
  }

  async function createPr() {
    if (!repo || fixableCategories.length === 0) return;
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/fix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          domain: audit.domain,
          repo,
          categories: fixableCategories.map((c) => c.key),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create PR");
      setState({ status: "done", prUrl: data.prUrl });
    } catch (e) {
      setState({
        status: "error",
        message: e instanceof Error ? e.message : "Failed to create PR",
      });
    }
  }

  if (!github.connected) {
    return (
      <div className="mt-4 rounded-xl border border-gray-200 p-4 text-sm text-gray-600">
        Connect GitHub to select a repository. PR execution is currently disabled.{" "}
        <a
          href="/signin"
          className="font-semibold text-accent-600 underline underline-offset-2"
        >
          Sign in with GitHub
        </a>
      </div>
    );
  }

  if (github.repos.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-gray-200 p-4 text-sm text-gray-500">
        No public repos found.
      </div>
    );
  }

  if (fixableCategories.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-gray-200 p-4 text-sm text-gray-500">
        No automated fixes needed — everything fixable already looks good.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-gray-200 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="fix-repository" className="text-sm text-gray-600">
          Repo
        </label>
        <select
          id="fix-repository"
          value={repo}
          onChange={(e) => selectRepo(e.target.value)}
          className="max-w-[260px] rounded border border-gray-200 bg-white px-2 py-1.5 font-mono text-xs text-gray-700"
          disabled={state.status === "loading"}
        >
          {github.repos.map((r) => (
            <option key={r.fullName} value={r.fullName}>
              {r.fullName}
            </option>
          ))}
        </select>
        {state.status === "done" ? (
          <a
            href={state.prUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-xs font-semibold text-accent-600 underline underline-offset-2"
          >
            PR created: view it →
          </a>
        ) : (
          <button
            onClick={createPr}
            disabled={state.status === "loading" || !repo}
            className="rounded bg-accent-600 px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-accent-700 disabled:opacity-50"
          >
            {state.status === "loading"
              ? "Creating PR…"
              : `Create PR with all fixes (${fixableCategories.length})`}
          </button>
        )}
      </div>
      {state.status === "error" && (
        <p className="mt-2 text-xs text-red-600">{state.message}</p>
      )}
      <ul className="mt-4 space-y-1.5">
        {fixableCategories.map((c) => (
          <li key={c.key} className="flex items-center gap-2 text-sm text-gray-600">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" />
            {c.name}
            <span className="font-mono text-[11px] text-gray-400">{c.key}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ReportView({ domain }: { domain: string }) {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [github, setGithub] = useState<{ connected: boolean; repos: Repo[] } | null>(null);
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/audit/${encodeURIComponent(domain)}/history?limit=12`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: HistoryPoint[]) => {
        if (!cancelled) setHistory(Array.isArray(d) ? d : []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [domain]);

  useEffect(() => {
    if (!audit) return;
    let cancelled = false;
    fetch("/api/github/repos")
      .then((r) => (r.ok ? r.json() : { connected: false, repos: [] }))
      .then((d) => {
        if (!cancelled)
          setGithub({ connected: !!d.connected, repos: d.repos ?? [] });
      })
      .catch(() => {
        if (!cancelled) setGithub({ connected: false, repos: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [audit]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        // Try cache first
        const cached = await fetch(`/api/audit/${encodeURIComponent(domain)}`);
        if (cached.ok) {
          const data = await cached.json();
          if (!cancelled) setAudit(data);
          return;
        }
        // Run a fresh audit
        const res = await fetch("/api/audit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: domain }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Audit failed");
        if (!cancelled) setAudit(data);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Audit failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [domain]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-24 text-center">
        <div className="mx-auto mb-6 h-10 w-10 animate-spin rounded-full border-2 border-gray-200 border-t-accent-500" />
        <h1 className="text-2xl font-semibold">Readiness report</h1>
        <p role="status" className="mt-3 text-sm text-gray-600">
          auditing {domain} — crawling pages, checking llms.txt, schemas, robots…
        </p>
        <p className="mt-2 text-xs text-gray-400">usually takes 10-30 seconds</p>
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <h1 className="text-2xl font-semibold">Audit failed</h1>
        <p role="alert" className="mt-2 text-sm text-gray-500">{error || "Unknown error"}</p>
        <a href="/" className="text-link mt-4">Try another website</a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="report-overview">
        <div>
          <h1 className="report-title">{audit.domain}</h1>
          <p className="report-summary">AI-search readiness: {label(audit.overallScore)}.</p>
          <p className="report-score"><span className={scoreColor(audit.overallScore)}>{audit.overallScore}</span><span> / 100</span></p>
          <p className="report-summary">{audit.pagesCrawled} pages crawled. Audited {new Date(audit.crawledAt).toLocaleString()}.</p>
          <details className="mt-4 text-sm" style={{overflowWrap:'anywhere'}}><summary>Audit evidence and limitations</summary><p>Method {audit.methodology?.version||'legacy, provenance unavailable'}; source {audit.methodology?.sourceVersion||'unknown'}. Sampled technical readiness, not measured citations, traffic or enquiries. Method changes are not comparable score improvements.</p>{audit.methodology?.panel&&<><p>Selected {audit.methodology.panel.selected.length}, successful {audit.methodology.panel.receipts.filter(p=>p.outcome==='ok').length}, failed {audit.methodology.panel.receipts.filter(p=>p.outcome==='failed').length}. Selection {audit.methodology.panel.selection}.</p><p>Started {audit.methodology.panel.startedAt}; finished {audit.methodology.panel.finishedAt}. Panel SHA-256 {audit.methodology.panel.panelSha256}.</p><ul>{audit.methodology.panel.receipts.map(p=><li key={p.requestedUrl}>{p.requestedUrl}: {p.outcome}, HTTP {p.status??'unknown'}; final {p.finalUrl||'unavailable'}; Evaluated decoded HTML SHA-256 {p.evaluatedTextSha256||'unavailable'}</li>)}</ul><details><summary>Excluded pages ({audit.methodology.panel.excluded.length})</summary><ul>{audit.methodology.panel.excluded.map((p,i)=><li key={i}>{p.url}: {p.reason}</li>)}</ul></details><p>For a matched HTML-panel retest use these exact selected pages and the same method/source. Failed coverage or changed redirects invalidate matching. Auxiliary files and sitemap/status-check scopes remain live: aggregate score comparability is unverified. Excluded URLs are discovered candidates only; sitemap indexes read at most three children. Hashes cover evaluated decoded text, not raw response bytes.</p></>}</details>
          <p className="text-sm text-gray-600">Weighted website checks, not a prediction of citations. Review the evidence and ranked fixes below.</p>
        </div>
        <div className="report-categories" aria-label="Category scores">
          {audit.categories.map((c) => (
            <div key={c.key} className="report-category-row">
              <span>{c.name}</span>
              <div className="h-1.5 bg-gray-200" aria-hidden="true"><div className="h-full bg-accent-600" style={{ width: `${c.score}%` }} /></div>
              <span>{c.score}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Score history trend */}
      {history && history.length >= 2 && (
        <ScoreHistory points={[...history].reverse()} />
      )}

      <OwnedTracking domain={domain} />

      {/* Top fixes */}
      {audit.topFixes.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">
            Suggested fixes for manual review
          </h2>
          <ol className="mt-4 space-y-3">
            {audit.topFixes.map((f, i) => (
              <li
                key={i}
                className="flex items-start gap-3 rounded-xl border border-gray-200 p-4"
              >
                <span className="mt-0.5 font-mono text-sm text-gray-400">{i + 1}.</span>
                <SeverityBadge s={f.severity} />
                <div>
                  <p className="text-sm font-medium">{f.message}</p>
                  <p className="mt-1 text-sm text-gray-500">{f.fix}</p>
                  <p className="mt-1 font-mono text-[11px] text-gray-400">{f.category}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Fix via GitHub PR */}
      {audit.topFixes.length > 0 && github && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">GitHub integration</h2>
          <p className="mt-2 text-sm text-gray-600">PR execution is disabled in this preview. Repository connection does not enable automatic changes.</p>
          <FixSection audit={audit} github={github} />
        </section>
      )}

      {/* Categories */}
      <section className="mt-12">
        <h2 className="text-lg font-semibold tracking-tight">Category detail</h2>
        <div className="mt-4 space-y-4">
          {audit.categories.map((c) => (
            <details
              key={c.key}
              className="group rounded-xl border border-gray-200"
              open={c.score < 80}
            >
              <summary className="flex cursor-pointer list-none items-center gap-4 p-4">
                <span className={`font-mono text-lg font-semibold ${scoreColor(c.score)}`}>
                  {c.score}
                </span>
                <span className="font-medium">{c.name}</span>
                <div className="ml-auto h-1.5 w-32 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full rounded-full ${barColor(c.score)}`}
                    style={{ width: `${c.score}%` }}
                  />
                </div>
              </summary>
              <ul className="space-y-2 border-t border-gray-100 p-4">
                {c.issues.map((iss, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm">
                    <SeverityBadge s={iss.severity} />
                    <div>
                      <p className="text-gray-800">{iss.message}</p>
                      {iss.fix && iss.severity !== "pass" && (
                        <p className="mt-0.5 text-gray-500">{iss.fix}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>

      <p className="mt-12 pb-10 text-center text-xs text-gray-400">
        Audited {new Date(audit.crawledAt).toLocaleString()} · results cached for 1 hour
      </p>
    </div>
  );
}
