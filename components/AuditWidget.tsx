"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emitProductEvent } from "./ProductTelemetry";
import { failureCopy, type FailureCopy } from "@/lib/failure-copy";
import { handReport } from "@/lib/report-handoff";
import type { Report } from "@/lib/report";

export default function AuditWidget() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [failure, setFailure] = useState<FailureCopy | null>(null);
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

  const site = url.trim().replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "");

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current || Date.now() < retryDeadline.current || !site) return;
    inFlight.current = true;
    setState("loading");
    setFailure(null);
    emitProductEvent("audit_started");
    try {
      const res = await fetch("/api/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim(), view: "report" }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) {
          const header = Number(res.headers.get("Retry-After") ?? body.retryAfterSeconds);
          const wait = Number.isFinite(header) && header > 0 ? Math.min(header, 86400) : 60;
          retryDeadline.current = Date.now() + wait * 1000;
          setRetryAt(retryDeadline.current);
          setWaitSeconds(wait);
        }
        setFailure(failureCopy(body, res.status, site));
        setState("error");
        return;
      }
      const report = body as Report;
      emitProductEvent("audit_completed");
      handReport(report);
      router.push(`/report/${encodeURIComponent(report.domain)}`);
    } catch {
      setFailure({ title: "We lost the connection", next: "Check you're online, then try again." });
      setState("error");
    } finally {
      inFlight.current = false;
    }
  }

  return <div className="audit-widget">
    <form onSubmit={run} className="audit-form" aria-busy={state === "loading"}>
      <label htmlFor="audit-url">Website address</label>
      <div className="audit-form-row">
        <input id="audit-url" type="text" inputMode="url" required autoComplete="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={url} onChange={e => setUrl(e.target.value)} placeholder="yourdomain.com" aria-describedby="audit-help" />
        <button type="submit" disabled={state === "loading" || waitSeconds > 0}>{state === "loading" ? "Checking" : waitSeconds > 0 ? `Wait ${waitSeconds}s` : state === "error" ? "Try again" : "Check my site"}</button>
      </div>
    </form>
    <p id="audit-help" className="audit-help">Free. No account.</p>
    {state === "loading" && <div className="audit-note" role="status"><p>Reading {site}: robots.txt, the sitemap and up to 10 pages.</p><div className="progress" aria-hidden="true"><span /></div></div>}
    {state === "error" && failure && <div className="audit-note" role="alert"><p><strong>{failure.title}.</strong> {failure.next}</p></div>}
  </div>;
}
