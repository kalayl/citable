"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
type Project = { id: string; config: { domain: string; brand: string; prompts: { id: string; text: string }[]; competitors: { domain: string; brand: string }[]; repeats: number } };
type Run = { id: string; status: string; result: any; createdAt: string };
export default function VisibilityPage() {
  const { data: session, status } = useSession();
  const [projects, setProjects] = useState<Project[]>([]), [runs, setRuns] = useState<Run[]>([]), [selected, setSelected] = useState<string>("");
  const [domain, setDomain] = useState(""), [brand, setBrand] = useState(""), [competitors, setCompetitors] = useState(""), [prompts, setPrompts] = useState(""), [repeats, setRepeats] = useState(1);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [learnings, setLearnings] = useState<any[]>([]);
  const [feedbackConsent, setFeedbackConsent] = useState(false), [postRunId, setPostRunId] = useState("");
  async function request(url: string, init?: RequestInit) {
    const res = await fetch(url, init); const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`); return body;
  }
  const mutation = (body: object, method = "POST"): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  async function guarded(fn: () => Promise<void>) { setBusy(true); setError(""); setNotice(""); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed"); } finally { setBusy(false); } }
  async function loadProjects() { setProjects(await request("/api/visibility/projects")); }
  useEffect(() => { if (status === "authenticated") void guarded(loadProjects); }, [status]);
  async function loadRuns(id: string) {
    setSelected(id); const [r, l] = await Promise.all([request(`/api/visibility/projects/${id}/runs`), request(`/api/feedback?projectId=${id}`)]); setRuns(r); setLearnings(l);
  }
  async function create() {
    const list = prompts.split("\n").map((s) => s.trim()).filter(Boolean).map((text, i) => ({ id: `prompt-${i + 1}`, text }));
    const rivals = competitors.split("\n").filter(Boolean).map((s) => { const [domain, brand] = s.split("|").map((x) => x.trim()); return { domain, brand }; });
    await request("/api/visibility/projects", mutation({ domain, brand, competitors: rivals, prompts: list, repeats })); await loadProjects(); setNotice("Project saved. No provider requests have been sent.");
  }
  async function run(id: string) { const result = await request(`/api/visibility/projects/${id}/runs`, mutation({ idempotencyKey: crypto.randomUUID() })); await loadRuns(id); setNotice(`Run ${result.status}. Provider API evidence only, not consumer AI monitoring.`); }
  async function feedback(run: Run, kind: string, data: object) {
    if (!feedbackConsent) throw new Error("Opt in to storing feedback first");
    await request("/api/feedback", mutation({ projectId: selected, runId: run.id, kind, consent: true, data })); await loadRuns(selected); setNotice("Learning saved for human review. No customer content or scoring weights were changed.");
  }
  if (status === "loading") return <main className="max-w-4xl mx-auto p-8">Loading sign-in state...</main>;
  if (!session) return <main className="max-w-4xl mx-auto p-8"><h1 className="text-2xl font-bold">Measured visibility projects</h1><p>Private prompt panels require sign-in.</p><a href="/signin" className="underline">Sign in</a></main>;
  return <main className="max-w-5xl mx-auto px-4 py-8">
    <nav className="mb-4 space-x-4"><a href="/" className="underline">Readiness audit</a><a href="/onboarding" className="underline">Methodology and onboarding</a><a href="/sharing" className="underline">Opt-in report sharing</a></nav>
    <h1 className="text-3xl font-bold">Measured provider-API visibility</h1>
    <p className="mt-3 mb-5">Separate from the eleven-category heuristic score. Raw answers, actual citation annotations, mentions and repeat denominators are preserved. Not consumer ChatGPT, Claude UI or Google AI Overviews.</p>
    {error && <p role="alert" className="p-3 border border-red-500 text-red-700">{error}</p>}{notice && <p role="status" className="p-3 border">{notice}</p>}
    <fieldset disabled={busy} className="p-4 border rounded my-5 space-y-3"><legend className="font-bold">Create private project (five maximum)</legend>
      <label className="block">Website domain<input className="w-full p-2 border rounded" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" /></label>
      <label className="block">Exact brand name<input className="w-full p-2 border rounded" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Example" /></label>
      <label className="block">Competitors, one per line: domain | brand<textarea className="w-full p-2 border rounded" value={competitors} onChange={(e) => setCompetitors(e.target.value)} placeholder="competitor.com | Competitor" /></label>
      <label className="block">Unbiased questions, one per line (eight maximum)<textarea className="w-full p-2 border rounded h-28" value={prompts} onChange={(e) => setPrompts(e.target.value)} placeholder="Which tools help a small SaaS team improve AI-search readiness?" /></label>
      <label>Repeats (maximum twelve total requests)<select className="ml-3 border p-2" value={repeats} onChange={(e) => setRepeats(Number(e.target.value))}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></label>
      <button className="block border p-2 rounded" onClick={() => void guarded(create)} disabled={!domain || !brand || !prompts}>Save project (no spend)</button>
    </fieldset>
    <p className="text-sm mb-5">Run requests are finite and reserve the operator-configured maximum cost before sending. Missing database/provider activation or exhausted budgets refuse the run. Provider prices must be reviewed by the operator; reservation is not a billing reconciliation.</p>
    {projects.map((p) => <section key={p.id} className="p-4 border rounded mb-5"><h2 className="text-xl font-bold">{p.config.brand} ({p.config.domain})</h2><p>{p.config.prompts.length} prompts x {p.config.repeats} repeats; {p.config.competitors.length} competitors</p>
      <div className="my-3 flex gap-4"><button disabled={busy} className="underline" onClick={() => void guarded(() => loadRuns(p.id))}>Evidence history</button><button disabled={busy} className="underline" onClick={() => { if (window.confirm("Send this finite panel to the configured provider?")) void guarded(() => run(p.id)); }}>Run provider panel</button>
        <button disabled={busy} className="underline" onClick={() => { if (window.confirm("Delete this project, all runs and feedback? This cannot be undone.")) void guarded(async () => { await request(`/api/visibility/projects/${p.id}`, mutation({}, "DELETE")); setRuns([]); setSelected(""); await loadProjects(); }); }}>Delete project and evidence</button></div>
      {selected === p.id && <div><label className="block mb-4"><input type="checkbox" checked={feedbackConsent} onChange={(e) => setFeedbackConsent(e.target.checked)} /> I opt in to storing feedback and experiments with this project. No automatic repository or scoring changes.</label>
        {runs.map((r) => <article key={r.id} className="p-3 border rounded mb-4"><h3 className="font-bold">{r.status} | {new Date(r.createdAt).toLocaleString()}</h3><p className="text-xs break-all">Run ID: {r.id}</p><p>{r.result?.provider} {r.result?.model} {r.result?.mode}</p>{r.result?.error && <p role="alert">{r.result.error}</p>}
          {r.result?.shareOfVoice?.map((s: any) => <p key={s.domain}>{s.brand}: mentioned in {s.mentions}/{s.denominator} completed answers, cited in {s.citations}/{s.denominator}; {s.excluded} failed/partial excluded of {s.attempted} attempts. Share of voice {s.shareOfVoice === null ? "undefined (no mentions)" : `${Math.round(s.shareOfVoice * 100)}%`} of {s.shareOfVoiceDenominator} brand-answer mentions.</p>)}
          {r.result?.answers?.map((a: any, i: number) => <details key={i} className="p-2 border mt-2"><summary>{a.status}: {a.prompt} (repeat {a.repeat})</summary><p>{a.timestamp} | {a.model} | {a.mode} | {a.responseId}</p>{a.error && <p className="text-red-700">{a.error}</p>}<pre className="whitespace-pre-wrap text-sm">{a.answer || "No answer"}</pre><ul>{a.citations?.map((c: any) => <li key={c.url}><a href={c.url} target="_blank" rel="noopener noreferrer" className="underline break-all">{c.title || c.url}</a></li>)}</ul><p className="text-xs">Token usage: {JSON.stringify(a.tokenUsage || "not returned")}</p></details>)}
          <div className="flex gap-3 my-3"><button className="underline" disabled={busy || !feedbackConsent || r.status === "running"} onClick={() => void guarded(() => feedback(r, "helpful", {}))}>Helpful</button><button className="underline" disabled={busy || !feedbackConsent || r.status === "running"} onClick={() => void guarded(() => feedback(r, "not_helpful", {}))}>Not helpful</button></div>
          {r.result?.recommendations?.map((rec: any) => <div key={rec.id} className="border p-2 mt-3"><h4 className="font-bold">Missed citation: {rec.prompt}</h4><p>{rec.action}</p><p>{rec.hypothesis}</p><p className="text-xs">{rec.uncertainty}</p><p>Sources: {rec.evidence.map((c: any) => c.url).join(", ") || "No citations returned; no source authority inferred"}</p>
            <button disabled={busy || !feedbackConsent} className="underline" onClick={() => void guarded(() => feedback(r, "experiment_proposed", { recommendationId: rec.id, hypothesis: rec.hypothesis, baselineRunId: r.id, rollback: "Restore previous content revision if the manual change harms usefulness or measured outcomes" }))}>Save experiment hypothesis and baseline</button></div>)}
          {r.result?.recommendations?.length > 0 && <details className="mt-3"><summary>Record a human-approved experiment outcome</summary><label>Post-fix run ID<input className="block border p-2 w-full" value={postRunId} onChange={(e) => setPostRunId(e.target.value)} /></label><button disabled={busy || !feedbackConsent || !postRunId} className="underline" onClick={() => { if (window.confirm("Confirm you reviewed and approved the manual content change. This records evidence only, not a causal claim.")) void guarded(() => feedback(r, "experiment_outcome", { baselineRunId: r.id, postRunId, humanApproved: true, outcome: "inconclusive", note: "Human-reviewed before/after panel; needs larger sample before drawing conclusions" })); }}>Save exploratory before/after record</button></details>}
        </article>)}
        <h3 className="font-bold">Learning backlog</h3>{learnings.map((l) => <p key={l.id}>{l.kind}: {l.data?.hypothesis || l.data?.outcome || "Feedback saved"} (human review only)</p>)}{!runs.length && <p>No runs yet.</p>}
      </div>}
    </section>)}
    {!projects.length && <p>No private projects yet. Database configuration is required.</p>}
  </main>;
}
