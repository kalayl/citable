"use client";

import { useEffect, useRef, useState } from "react";
import MeasurementSummary, { LegacyScoreNote } from "./MeasurementSummary";
import type { PublicMeasurement } from "@/lib/audit-measurement";
import { emitProductEvent } from "./ProductTelemetry";


type Issue = {
  severity: "critical" | "warning" | "pass";
  message: string;
  fix: string;
  locked?: boolean;
};

type CategoryResult = {
  name: string;
  key?: string;
  score: number;
  issues: Issue[];
  topFixes: Issue[];
};

type AuditResult = {
  measurement?: PublicMeasurement;
  domain: string;
  overallScore: number;
  categories: CategoryResult[];
  topFixes: Issue[];
  crawledAt: string;
  locked?: boolean;
};

function barColor(_score: number) { return "bg-gray-500"; }



export default function AuditWidget() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState<"quota" | "service" | "other">("other");
  const [retryAt, setRetryAt] = useState(0);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const inFlight = useRef(false);
  const retryDeadline = useRef(0);

  useEffect(() => {
    if (!retryAt) return;
    const tick = () => setWaitSeconds(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [retryAt]);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current || Date.now() < retryDeadline.current) return;
    const value = url.trim();
    if (!value) return;
    inFlight.current = true;
    setState("loading");
    emitProductEvent("audit_started");
    setError("");
    setErrorKind("other");
    setResult(null);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: value }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const recoverable = res.status === 429 || res.status === 503;
        setErrorKind(res.status === 429 ? "quota" : res.status >= 500 ? "service" : "other");
        if (recoverable) {
          const header = res.headers.get("Retry-After");
          const seconds = header && /^\d+$/.test(header) ? Number(header)
            : header ? Math.ceil((Date.parse(header) - Date.now()) / 1000)
            : Number(body.retryAfterSeconds);
          const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86400) : 60;
          retryDeadline.current = Date.now() + wait * 1000;
          setRetryAt(retryDeadline.current);
          setWaitSeconds(wait);
        }
        throw new Error(body.error || `Audit failed (${res.status})`);
      }

      const data: AuditResult = await res.json();
      setResult(data);
      emitProductEvent("audit_completed");
      setState("done");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Audit failed");
      setState("error");
    } finally {
      inFlight.current = false;
    }
  }

  const audited = result?.domain || url.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <div className="w-full max-w-xl">
      <form onSubmit={run} className="audit-form" aria-busy={state === "loading"}>
        <label htmlFor="audit-url">Website URL</label>
        <div className="audit-form-row">
          <input
            id="audit-url"
            type="text"
            inputMode="url"
            required
            autoComplete="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="yourdomain.com"
            aria-label="Website URL"
            aria-describedby="audit-help"
          />
        <button
          type="submit"
          disabled={state === "loading" || waitSeconds > 0}
        >
          {state === "loading" ? "Auditing…" : waitSeconds > 0 ? `Wait ${waitSeconds}s` : state === "error" ? "Try again" : "Run a free audit"}
        </button>
        </div>
      </form>
      <p id="audit-help" className="mt-3 text-sm text-gray-600">
        Free audit. No signup required.
      </p>

      {state === "loading" && (
        <div className="sketch-card mt-6 p-6" role="status">
          <div className="flex items-center gap-3 text-sm text-gray-500">
            <span className="h-2 w-2 animate-pulse-soft rounded-full bg-accent-500" />
            Crawling {audited}… checking llms.txt, schema, robots, sitemaps…
          </div>
          <div className="ink-bar mt-4 h-1.5 overflow-hidden bg-gray-100">
            <div className="ink-bar h-full w-1/3 animate-pulse-soft bg-accent-100" />
          </div>
        </div>
      )}

      {state === "error" && (
        <div className="sketch-card mt-6 p-6" role="alert">
          <p className="text-sm text-gray-700">
            <span className="font-medium text-red-500">Audit failed:</span>{" "}
            {error}
          </p>
          <p className="mt-2 text-xs text-gray-400">
            {errorKind === "quota"
              ? "Please wait for the cooldown, then choose Try again. No audit will run automatically."
              : errorKind === "service"
                ? "Your URL has not been identified as the problem. Please try again later. No audit will run automatically."
                : "Check the URL is correct and publicly accessible, then try again."}
          </p>
        </div>
      )}

      {state === "done" && result && (
        <div className="sketch-card mt-6 p-6 text-left" aria-live="polite">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-hand text-base text-gray-500">
                Website observations: {audited}
              </p>
              <MeasurementSummary measurement={result.measurement} />
              <p className="mt-3 text-sm text-gray-600">Experimental legacy score</p>
              <p className="mt-1 font-serif text-2xl font-semibold text-gray-900">
                {result.overallScore}
                <span className="text-lg font-normal text-gray-400">/100</span>
              </p>
            </div>

          </div>
          <LegacyScoreNote />
          <div className="mt-5 space-y-3">
            {result.categories.map((c, i) => (
              <div key={c.name}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-gray-700">{c.key === "ai-visibility" ? "Brand and entity metadata" : c.name}</span>
                  <span className="tabular-nums text-gray-500">Legacy {c.score}/100</span>
                </div>
                <MeasurementSummary category={c} measurement={result.measurement} />
                <div className="ink-bar mt-1 h-1.5 overflow-hidden bg-gray-100">
                  <div
                    className={`ink-bar h-full origin-left animate-bar-grow ${barColor(c.score)}`}
                    style={{
                      width: `${c.score}%`,
                      animationDelay: `${i * 70}ms`,
                    }}
                  />
                </div>
                {c.issues.length > 0 && (
                  <p className="mt-1 text-xs text-gray-400">
                    {c.issues.length} emitted observation{c.issues.length > 1 ? "s" : ""} (not a confirmed-issue count)
                  </p>
                )}
              </div>
            ))}
          </div>

          {result.topFixes.length > 0 && (
            <div className="sketch-border-soft mt-5 bg-gray-50 p-4">
              <p className="font-hand text-base text-accent-600">
                Suggested fixes for manual review
              </p>
              <ol className="mt-3 space-y-2 text-xs text-gray-600">
                {result.topFixes.slice(0, 3).map((fix, i) => (
                  <li key={i}>
                    <span className="mr-2 font-hand text-sm font-medium text-accent-600">{i + 1}.</span>
                    {fix.message}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {result.locked && (() => {
            const lockedIssues = result.categories.flatMap((c) =>
              c.issues.filter((i) => i.locked)
            );
            if (lockedIssues.length === 0) return null;
            return (
              <div className="sketch-border-soft relative mt-5 overflow-hidden bg-gray-50 p-4">
                <p className="font-hand text-base text-gray-500">
                  {lockedIssues.length} more issue
                  {lockedIssues.length > 1 ? "s" : ""} + fix instructions in the
                  full report
                </p>
                <ul
                  className="mt-3 space-y-2 text-xs text-gray-500 blur-[3px] select-none"
                  aria-hidden
                >
                  {lockedIssues.slice(0, 4).map((issue, i) => (
                    <li key={i}>• {issue.message}</li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <a
                    href="#pricing"
                    className="sketch-btn flex-1 bg-accent-600 px-4 py-2 text-center text-xs font-medium text-white"
                  >
                    Read preview availability
                  </a>
                  <a
                    href="#pricing"
                    className="sketch-btn flex-1 border border-gray-300 bg-white px-4 py-2 text-center text-xs font-medium text-gray-700"
                  >
                    View preview scope
                  </a>
                </div>
              </div>
            );
          })()}

          <a
            href={`/report/${audited}`}
            className="mt-4 block text-center text-sm font-medium text-accent-600 hover:text-accent-700"
          >
            View full report →
          </a>
        </div>
      )}
    </div>
  );
}
