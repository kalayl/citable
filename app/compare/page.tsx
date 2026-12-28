"use client";

import { useState } from "react";
import Link from "next/link";
import AccessMap, { rowsFrom, statusOf } from "@/components/AccessMap";
import { Icon } from "@/components/Pictures";
import { SHORT, StatusMark } from "@/components/Verdict";
import { failureCopy, type FailureCopy } from "@/lib/failure-copy";
import type { Report } from "@/lib/report";

type Pair = { you: Report; them: Report };

function Address({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <div><label htmlFor={id}>{label}</label><input id={id} type="text" inputMode="url" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} /></div>;
}

export default function ComparePage() {
  const [you, setYou] = useState("");
  const [them, setThem] = useState("");
  const [loading, setLoading] = useState(false);
  const [pair, setPair] = useState<Pair | null>(null);
  const [failure, setFailure] = useState<FailureCopy | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (loading || !you.trim() || !them.trim()) return;
    setLoading(true); setFailure(null); setPair(null);
    try {
      const res = await fetch("/api/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ you: you.trim(), them: them.trim() }) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setPair(body);
      else if (/same domain/.test(body.error ?? "")) setFailure({ title: "Those are the same website", next: "Enter two different addresses." });
      else setFailure(failureCopy(body, res.status, body.domain ?? "one of those sites"));
    } catch { setFailure({ title: "We lost the connection", next: "Check you're online, then try again." }); }
    finally { setLoading(false); }
  }

  const sites = pair ? [pair.you, pair.them] : [];
  return <main className="report page-frame">
    <h1 className="compare-title">Compare two websites</h1>
    <form onSubmit={run} className="compare-form audit-form" aria-busy={loading}>
      <Address id="compare-you" label="Your website" value={you} onChange={setYou} placeholder="yourdomain.com" />
      <Address id="compare-them" label="Another website" value={them} onChange={setThem} placeholder="theirdomain.com" />
      <button type="submit" disabled={loading}>{loading ? "Checking" : "Compare"}</button>
    </form>
    {loading && <div className="audit-note" role="status"><p>Reading both websites. This usually takes a few seconds.</p><div className="progress" aria-hidden="true"><span /></div></div>}
    {failure && <div className="audit-note" role="alert"><p><strong>{failure.title}.</strong> {failure.next}</p></div>}
    {pair && <section aria-label="Comparison">
      <div className="compare-verdicts">{sites.map(s => <div key={s.domain}><h2>{s.domain}</h2><AccessMap rows={rowsFrom(s.verdict.crawlers)} read={statusOf(s.verdict, "read")} clear={statusOf(s.verdict, "clear")} /><p><Link href={`/report/${encodeURIComponent(s.domain)}`}>Open the report for {s.domain}</Link></p></div>)}</div>
      <table className="compare-table"><thead><tr><th scope="col"><span className="sr-only">Question</span></th>{sites.map(s => <th scope="col" key={s.domain}>{s.domain}</th>)}</tr></thead>
        <tbody>{pair.you.verdict.questions.map((q, i) => q.id !== "mention" && <tr key={q.id}><th scope="row"><Icon name={q.id} /><span aria-hidden="true">{SHORT[q.id]}</span><span className="sr-only">{q.question}</span></th>{sites.map(s => <td key={s.domain}><StatusMark status={s.verdict.questions[i].status} label={s.verdict.questions[i].label} /></td>)}</tr>)}</tbody></table>
      <p className="fixes-note">Based on up to 10 pages from each site.</p>
    </section>}
  </main>;
}
