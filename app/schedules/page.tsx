"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { emitProductEvent } from "@/components/ProductTelemetry";
import { LegacyScoreNote } from "@/components/MeasurementSummary";
export default function SchedulesPage() {
  const { status } = useSession(); const [domain, setDomain] = useState(""), [frequency, setFrequency] = useState("weekly"), [schedules, setSchedules] = useState<any[]>([]), [history, setHistory] = useState<any[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function request(url: string, body?: object, method = "POST") { const res = await fetch(url, body ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined); const data = await res.json(); if (!res.ok) throw new Error(data.error || "Request failed"); return data; }
  async function load() { setSchedules(await request("/api/audit/schedule")); }
  async function action(fn: () => Promise<void>) { setBusy(true); setError(""); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed"); } finally { setBusy(false); } }
  useEffect(() => { if (status === "authenticated") void action(load); }, [status]);
  return <main className="max-w-3xl mx-auto p-8"><h1 className="text-3xl font-bold">Audit history and schedules</h1><p className="my-4">Database and authenticated cron configuration are required. Due schedules are claimed at most five per invocation. Daily/weekly cadence depends on the operator's cron frequency. Email alerts are not enabled.</p>
    {status !== "authenticated" ? <a href="/signin" className="underline">Sign in</a> : <><label className="block mb-2" htmlFor="schedule-domain">Website domain</label><input id="schedule-domain" className="border p-2" placeholder="example.com" value={domain} onChange={(e) => setDomain(e.target.value)} /><select aria-label="Audit frequency" className="border p-2 ml-3" value={frequency} onChange={(e) => setFrequency(e.target.value)}><option>weekly</option><option>daily</option></select>
      <button className="block border p-2 my-3" disabled={busy || !domain} onClick={() => void action(async () => { await request("/api/audit/schedule", { domain, frequency, alertOptIn: false }); await load(); })}>Save schedule</button>
      <button className="underline" disabled={busy || !domain} onClick={() => void action(async () => { emitProductEvent("re_audit_requested"); await request(`/api/audit/${encodeURIComponent(domain)}/history`, {}); setHistory(await request(`/api/audit/${encodeURIComponent(domain)}/history`)); })}>Run fresh re-audit now (cache bypass)</button>
      {schedules.map((s) => <div key={s.id} className="border p-3 my-3"><p>{s.domain}: {s.frequency}, due {new Date(s.nextRunAt).toLocaleString()}</p><p>Last run: {s.lastAuditAt || "never"}; {s.lastError || "no recorded failure"}</p><button className="underline mr-4" disabled={busy} onClick={() => void action(async () => { setDomain(s.domain); setHistory(await request(`/api/audit/${s.domain}/history`)); })}>Owned history</button><button className="underline" disabled={busy} onClick={() => void action(async () => { await request("/api/audit/schedule", { domain: s.domain }, "DELETE"); await load(); })}>Delete schedule</button></div>)}
      <h2 className="font-bold mt-5">Experimental legacy history for selected domain</h2><LegacyScoreNote />{history.map((h, i) => <p key={i}>{h.createdAt}: {h.overallScore}/100</p>)}
      <button className="underline mt-3" disabled={busy || !domain} onClick={() => { if (window.confirm("Delete all your history for this domain?")) void action(async () => { await request(`/api/audit/${encodeURIComponent(domain)}/history`, {}, "DELETE"); setHistory([]); }); }}>Delete owned history</button>
    </>}{error && <p role="alert" className="text-red-700 my-3">{error}</p>}<a href="/visibility" className="underline block mt-5">Measured provider projects</a></main>;
}
