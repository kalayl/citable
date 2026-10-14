"use client";
import { useEffect, useState, use } from "react";
export default function SharedPage({ params }: { params: Promise<Record<"token", string>> }) {
  const { token } = use(params); const [report, setReport] = useState<any>(null), [error, setError] = useState("");
  useEffect(() => { fetch(`/api/share/${token}`, { cache: "no-store" }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setReport(d); }).catch((e) => setError(e.message)); }, [token]);
  return <main className="max-w-3xl mx-auto p-8"><h1 className="text-3xl font-bold">Shared readiness report</h1>{error ? <p role="alert">{error}</p> : report ? <><h2 className="text-2xl my-4">{report.domain}: {report.overallScore}/100</h2><p>{report.methodology}</p><p>Audited {report.crawledAt}</p>{report.categories.map((c: any) => <p key={c.key}>{c.name}: {c.score}/100</p>)}</> : <p>Loading...</p>}<a href="/" className="underline block mt-5">Run your own readiness audit</a></main>;
}
