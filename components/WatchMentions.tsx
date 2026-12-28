"use client";
import { useState } from "react";
import { StatusMark } from "./Verdict";
import type { Mentions, Told } from "@/lib/mentions";

const ENGINES = [["chatgpt", "ChatGPT model"], ["perplexity", "Perplexity"]] as const;
const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const Mark = ({ told }: { told?: Told }) => !told ? <StatusMark status="unknown" label="No answer" /> : told.named ? <StatusMark status="good" label={told.linked ? "Named, linked" : "Named"} /> : told.linked ? <StatusMark status="fix" label="Linked only" /> : <StatusMark status="unknown" label="Not named" />;

function Setup({ mentions, domain, busy, save, cancel }: { mentions: Mentions | null; domain: string; busy: boolean; save: (data: object) => void; cancel?: () => void }) {
  const guess = domain.replace(/^www\./, "").split(".")[0];
  const [name, setName] = useState(mentions?.name ?? guess[0].toUpperCase() + guess.slice(1)), [rivals, setRivals] = useState(mentions?.rivals.join(", ") ?? ""), [asked, setAsked] = useState(mentions?.questions.join("\n") ?? "");
  const questions = asked.split("\n").map(q => q.trim()).filter(Boolean);
  return <form className="watch-form" onSubmit={e => { e.preventDefault(); save({ name, rivals: rivals.split(",").map(r => r.trim()).filter(Boolean), questions }); }}>
    <label htmlFor="m-name">The name people call you</label><input id="m-name" type="text" required maxLength={60} value={name} onChange={e => setName(e.target.value)} />
    <label htmlFor="m-ask">Questions to ask each week <span className="soft">(one per line, up to 5)</span></label>
    <textarea id="m-ask" rows={5} required placeholder={"What's the best bike shop in Leeds?\nWho repairs electric bikes near Leeds?"} value={asked} onChange={e => setAsked(e.target.value)} />
    <label htmlFor="m-rivals">Rivals to look for <span className="soft">(optional, up to 3 names)</span></label><input id="m-rivals" type="text" placeholder="Name, name" value={rivals} onChange={e => setRivals(e.target.value)} />
    <p className="soft q-note">Leave your own name out of the questions. They go to OpenAI and Perplexity.</p>
    <div className="watched-actions"><button type="submit" className="button-main" disabled={busy || !questions.length || questions.length > 5}>{mentions ? "Save" : "Start asking"}</button>{cancel && <button type="button" className="button-quiet" onClick={cancel}>Cancel</button>}</div>
  </form>;
}
export default function WatchMentions({ mentions: m, domain, busy, save, stop }: { mentions: Mentions | null; domain: string; busy: boolean; save: (data: object) => void; stop: () => void }) {
  const [editing, setEditing] = useState(false);
  if (!m) return <><p>We&apos;ll ask AI your customers&apos; questions every week, and show you who it names.</p><Setup mentions={null} domain={domain} busy={busy} save={save} /></>;
  if (editing) return <Setup mentions={m} domain={domain} busy={busy} save={d => { save(d); setEditing(false); }} cancel={() => setEditing(false)} />;
  return <>
    {m.note ? <p role="status">{m.note}</p> : !m.answers && <p role="status">Asking now. The first answers take a minute or two.</p>}
    {m.answers > 0 && <>
      <p><strong>{m.name}</strong> was named in <strong>{m.named} of {m.answers}</strong> answers on {day(m.asked!)}.</p>
      {m.rounds.length > 1 && <ol className="mention-rounds" aria-label="Share of answers that named you, each week">{m.rounds.map(r => <li key={r.day} title={`${day(r.day)}: ${r.named} of ${r.answers}`}><span style={{ blockSize: `${Math.max(3, (r.named / r.answers) * 100)}%` }} className={r.named ? "bar-real" : "bar-none"} /><span className="sr-only">{day(r.day)}: {r.named} of {r.answers}</span></li>)}</ol>}
      <div className="q-group">{m.rows.map(r => <details key={r.question}><summary><span className="q-text">{r.question}</span>{ENGINES.map(([id, name]) => <span key={id} className="q-mark"><span className="soft">{name}</span><Mark told={r.told[id]} /></span>)}</summary>
        <div className="q-found">{ENGINES.map(([id, name]) => r.told[id] && <div key={id}><h4>{name}</h4><blockquote>{r.told[id].extract}</blockquote>{r.told[id].sources.length > 0 && <p className="soft">Used {r.told[id].sources.slice(0, 6).join(", ")}</p>}</div>)}</div></details>)}</div>
      {m.others.length > 0 && <><h3>Who gets named</h3><ul className="mention-bars">{[{ name: m.name, named: m.named }, ...m.others].sort((a, b) => b.named - a.named).map(o => <li key={o.name}><span>{o.name}</span><span className="mention-bar" aria-hidden="true"><span className={o.name === m.name ? "bar-real" : "bar-other"} style={{ inlineSize: `${(o.named / m.answers) * 100}%` }} /></span><span>{o.named} of {m.answers}</span></li>)}</ul></>}
      {m.sites.length > 0 && <><h3>Sites AI used most</h3><ul className="mention-sites">{m.sites.map(s => <li key={s.domain}><span>{s.domain}{s.own && " (you)"}</span><span className="soft">{s.answers} {s.answers === 1 ? "answer" : "answers"}</span></li>)}</ul></>}
      <p className="soft q-note">Answers change from day to day, so look at the trend. We ask the companies&apos; AI models with web search on. Their apps can answer differently.</p>
    </>}
    <p>{m.next && !m.note && m.answers > 0 && <>Next round {day(m.next)}. </>}<button type="button" className="link-button" disabled={busy} onClick={() => setEditing(true)}>Change the questions</button> <button type="button" className="link-button mention-stop" disabled={busy} onClick={() => { if (confirm("Stop asking and delete the answers?")) stop(); }}>Stop asking</button></p>
  </>;
}
