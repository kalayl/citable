"use client";
import { useState } from "react";
import { CopyButton, StatusMark } from "./Verdict";
import type { ReleaseResult } from "@/lib/release-check";
import { previewWorkflow, robotsWorkflow, WORKFLOW_PATH } from "@/lib/release-workflow";

export default function ReleaseCheck() {
  const [live, setLive] = useState(""), [preview, setPreview] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [result, setResult] = useState<ReleaseResult | null>(null);
  async function check(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setProblem(""); setResult(null);
    try {
      const res = await fetch("/api/release-check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ live, preview }) });
      const out = await res.json(); if (res.ok) setResult(out); else setProblem(out.error);
    } catch { setProblem("We lost the connection. Check you're online, then try again."); }
    setBusy(false);
  }
  return <>
    <form className="watch-form" onSubmit={check}>
      <label htmlFor="release-live">Live website</label>
      <input id="release-live" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="yourdomain.com" value={live} onChange={e => setLive(e.target.value)} />
      <label htmlFor="release-preview">New version</label>
      <input id="release-preview" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="staging.yourdomain.com" value={preview} onChange={e => setPreview(e.target.value)} />
      <button type="submit" className="button-main" disabled={busy || !live.trim() || !preview.trim()}>{busy ? "Comparing" : "Compare them"}</button>
      <p role="status" className="visits-status">{busy ? "Reading both versions. This takes up to a minute." : ""}</p>
      {problem && <p role="alert" className="visits-error">{problem}</p>}
    </form>
    {result && <section className="release-result" aria-label="Result">
      <h2>{result.headline}</h2>
      <ul className="watch-events">{result.problems.map(p => <li key={p.id}><ul><li><StatusMark status={result.status === "stop" ? "blocked" : "unknown"} label={result.status === "stop" ? "Stop" : "Setup"} />
        <div>{result.status === "stop" && <p><strong>{p.title}</strong></p>}<p>{p.detail}</p>{p.pages.length > 0 && <ul className="fix-pages">{p.pages.map(u => <li key={u}><a href={u} rel="nofollow noopener">{u}</a></li>)}</ul>}</div></li></ul></li>)}
        {result.notes.map(n => <li key={n}><ul><li><StatusMark status="unknown" label="Note" /><p>{n}</p></li></ul></li>)}</ul>
      {result.compared.length > 0 && <p className="soft">We compared {result.compared.length} {result.compared.length === 1 ? "page" : "pages"}.</p>}
    </section>}
    <h2>Run it on every change</h2>
    <p>Save this in your GitHub repository as <code>{WORKFLOW_PATH}</code>.</p>
    <CopyButton text={previewWorkflow(live)}>Copy the file</CopyButton>
    <div className="more release-more">
      <details><summary>See the file</summary><pre tabIndex={0}><code>{previewWorkflow(live)}</code></pre><p>It needs a host that makes a preview of each change and tells GitHub, as Vercel and Cloudflare Pages do.</p></details>
      <details><summary>Our previews need a sign-in</summary><p>We can&apos;t open those. This version checks only your robots.txt file. Change the <code>ROBOTS</code> line if yours is somewhere else.</p><pre tabIndex={0}><code>{robotsWorkflow(live)}</code></pre><CopyButton text={robotsWorkflow(live)} quiet>Copy the file</CopyButton></details>
      <details><summary>What stops a release</summary><ul><li>robots.txt shuts out AI search</li><li>A page disappears</li><li>A page asks not to be listed</li><li>A page is empty until scripts run</li><li>A page asks visitors to sign in</li><li>A page says it&apos;s a copy of the homepage</li></ul><p>Faults already on the live site don&apos;t stop it. If LLMScore is down, your release carries on with a warning.</p></details>
    </div>
  </>;
}
