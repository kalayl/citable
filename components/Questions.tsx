"use client";
import { useState } from "react";
import { CopyButton, StatusMark } from "./Verdict";
import { gapsAsText, MAX_QUESTIONS, type Level, type QuestionsResult, type Reply, type Row } from "@/lib/questions-report";
import type { VerdictStatus } from "@/lib/report";

const LOOK: Record<Level, [VerdictStatus, string]> = { yes: ["good", "Covered"], part: ["fix", "Partly"], no: ["blocked", "Not found"] };
const GROUPS: [Row["group"], string][] = [["behind", "They cover it better"], ["nobody", "Nobody covers it"], ["level", "Level"], ["ahead", "You cover it better"]];
const Mark = ({ reply }: { reply: Reply }) => <StatusMark status={LOOK[reply.level][0]} label={LOOK[reply.level][1]} />;
function Found({ name, reply, judged }: { name: string; reply: Reply; judged: boolean }) {
  return <div><h4>{name}</h4>{reply.level === "no" ? <p>No answer on the pages we read.</p> : <><blockquote>{reply.text}</blockquote><p><a href={reply.url!} rel="nofollow noopener">{reply.url}</a></p></>}
    {reply.lacks && <p className="soft">{judged && "Missing: "}{judged ? reply.lacks.replace(/\.$/, "") : reply.lacks}.</p>}</div>;
}
export default function Questions() {
  const [you, setYou] = useState(""), [them, setThem] = useState(""), [asked, setAsked] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [result, setResult] = useState<QuestionsResult | null>(null);
  const list = asked.split("\n").map(q => q.trim()).filter(Boolean);
  async function ask(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setProblem(""); setResult(null);
    try {
      const res = await fetch("/api/questions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ you, them, questions: list }) });
      const out = await res.json(); if (res.ok) setResult(out); else setProblem(out.error);
    } catch { setProblem("We lost the connection. Check you're online, then try again."); }
    setBusy(false);
  }
  const field = { type: "text", inputMode: "url", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;
  const groups = result?.them ? GROUPS : ([["nobody", "Not covered"], ["level", "Covered, or partly"]] as [Row["group"], string][]);
  return <>
    <form className="watch-form" onSubmit={ask} aria-busy={busy}>
      <label htmlFor="q-you">Your website</label><input id="q-you" {...field} placeholder="yourdomain.com" value={you} onChange={e => setYou(e.target.value)} />
      <label htmlFor="q-them">A rival <span className="soft">(optional)</span></label><input id="q-them" {...field} placeholder="theirdomain.com" value={them} onChange={e => setThem(e.target.value)} />
      <label htmlFor="q-list">Questions customers ask <span className="soft">(one per line, up to {MAX_QUESTIONS})</span></label>
      <textarea id="q-list" rows={6} placeholder={"How much does delivery cost?\nCan I return a sale item?\nDo you repair electric bikes?"} value={asked} onChange={e => setAsked(e.target.value)} />
      <button type="submit" className="button-main" disabled={busy || !you.trim() || !list.length || list.length > MAX_QUESTIONS}>{busy ? "Reading" : "Find the answers"}</button>
      <p className="soft q-note">Your questions and the pages&apos; text go to an AI model from OpenAI to be judged.</p>
      {(busy || list.length > MAX_QUESTIONS) && <p role="status" className="visits-status">{busy ? "Reading the pages most likely to answer. This takes up to a minute." : `That's ${list.length} questions. Ask up to ${MAX_QUESTIONS} at a time.`}</p>}
      {problem && <p role="alert" className="visits-error">{problem}</p>}
    </form>
    {result && <section className="q-result" aria-label="Result">
      <h2>{result.headline}</h2>
      {result.rows.some(r => r.you.level !== "yes") && <><CopyButton text={gapsAsText(result)}>Copy what&apos;s missing</CopyButton><p className="soft q-hint">Paste it to your AI or your writer.</p></>}
      {groups.map(([id, title]) => { const rows = result.rows.filter(r => r.group === id); return rows.length > 0 && <div key={id} className="q-group"><h3>{title} <span className="soft">{rows.length}</span></h3>
        {rows.map(r => <details key={r.question}><summary><span className="q-text">{r.question}</span><span className="q-mark"><span className="soft">You</span><Mark reply={r.you} /></span>{r.them && <span className="q-mark"><span className="soft">Them</span><Mark reply={r.them} /></span>}</summary>
          <div className="q-found"><Found name={result.you.domain} reply={r.you} judged={result.judgedBy === "ai"} />{r.them && <Found name={result.them!.domain} reply={r.them} judged={result.judgedBy === "ai"} />}</div></details>)}</div>; })}
      <p className="soft">We read {[result.you, result.them].filter(s => !!s).map(s => `${s.pagesRead} of ${s.pagesFound} pages on ${s.domain}`).join(" and ")}. {result.judgedBy === "ai" ? "An AI model judged the answers. Open a question to check for yourself." : "Our AI judge isn't available just now, so this only matched words. Open a question to judge the answer."}</p>
    </section>}
  </>;
}
