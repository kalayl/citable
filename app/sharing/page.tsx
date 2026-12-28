"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
export default function SharingPage() {
  const { status } = useSession(); const [domain, setDomain] = useState(""), [consent, setConsent] = useState(false), [shares, setShares] = useState<any[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function request(url: string, body?: object, method = "POST") {
    const res = await fetch(url, body ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
    const data = await res.json(); if (!res.ok) throw new Error(data.error || "Request failed"); return data;
  }
  async function load() { setShares(await request("/api/share")); }
  async function action(fn: () => Promise<void>) { setBusy(true); setError(""); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }
  useEffect(() => { if (status === "authenticated") void action(load); }, [status]);
  return <main className="max-w-3xl mx-auto p-8"><h1 className="text-3xl font-bold">Report sharing</h1><p className="my-4">The public projection shares domain, experimental legacy values and calculation disclosure, bounded outcome counts, coverage/applicability counts and audit timestamp. No receipt URLs or observation scopes are shared. Private prompts, raw crawled text, citations and feedback stay private. Random-token links expire in 30 days and can be revoked. Revoking a share does not delete audit history.</p>
    {status !== "authenticated" ? <a href="/signin" className="underline">Sign in to manage sharing</a> : <><label>Previously audited public domain<input className="block border p-2 w-full" value={domain} onChange={(e) => setDomain(e.target.value)} /></label>
      <label className="block my-3"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I explicitly consent to publicly sharing this website-observation projection.</label>
      <button className="border p-2" disabled={busy || !consent || !domain} onClick={() => void action(async () => { await request("/api/share", { domain, consent: true }); await load(); })}>Create share link</button>
      {shares.map((s) => <div key={s.token} className="my-3 p-3 border"><a className="underline break-all" href={`/shared/${s.token}`}>{s.domain}: /shared/{s.token}</a><p>Expires {new Date(s.expiresAt).toLocaleString()}</p><button className="underline" disabled={busy} onClick={() => void action(async () => { await request(`/api/share/${s.token}`, {}, "DELETE"); await load(); })}>Revoke</button></div>)}
    </>}{error && <p role="alert" className="text-red-700 my-4">{error}</p>}<a href="/" className="underline block mt-5">Back to readiness audit</a></main>;
}
