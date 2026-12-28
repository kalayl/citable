"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import AccessMap, { SEARCHERS } from "./AccessMap";
import OwnedTracking from "./OwnedTracking";
import VerdictReport from "./Verdict";
import { failureCopy, type FailureCopy } from "@/lib/failure-copy";
import { handReport, takeReport } from "@/lib/report-handoff";
import type { Report } from "@/lib/report";

export default function ReportView({ domain }: { domain: string }) {
  const { status } = useSession();
  const [report, setReport] = useState<Report | null>(null);
  const [failure, setFailure] = useState<FailureCopy | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailure(null);
      if (!fresh) {
        const handed = takeReport(domain);
        if (handed) return setReport(handed);
        const cached = await fetch(`/api/audit/${encodeURIComponent(domain)}?view=report`, { signal: controller.signal });
        if (cached.ok) return setReport(await cached.json());
      }
      setReport(null);
      const res = await fetch("/api/audit", { method: "POST", signal: controller.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ url: domain, view: "report", ...(fresh ? { fresh: true } : {}) }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setFailure(failureCopy(body, res.status, domain));
      handReport(body);
      setReport(body);
    }
    load().catch(() => { if (!controller.signal.aborted) setFailure({ title: "We lost the connection", next: "Check you're online, then try again." }); });
    return () => controller.abort();
  }, [domain, attempt, fresh]);

  if (failure) return <div className="report-message" role="alert"><h1>{failure.title}</h1><p>{failure.next}</p>
    <div className="report-actions"><button type="button" className="button-main" onClick={() => setAttempt(n => n + 1)}>Try again</button><Link href="/" className="button-quiet">Check another site</Link></div></div>;
  if (!report) return <div className="report-message" role="status"><h1>Checking {domain}</h1><AccessMap checking rows={SEARCHERS.map(s => ({ ...s, access: "unknown" }))} /></div>;
  return <>
    <VerdictReport key={report.crawledAt} report={report} />
    <div className="report-actions"><button type="button" className="button-quiet" onClick={() => { setReport(null); setFresh(true); setAttempt(n => n + 1); }}>Check again</button><Link href={`/watch?site=${encodeURIComponent(domain)}`} className="button-quiet">Tell me if this breaks</Link><Link href="/" className="button-quiet">Check another site</Link></div>
    {status === "authenticated" && <OwnedTracking domain={domain} />}
  </>;
}
