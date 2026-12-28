"use client";

import { useEffect, useRef, useState } from "react";
import type { CrawlerPurpose } from "@/lib/crawlers";
import AccessMap, { rowsFrom, statusOf } from "./AccessMap";
import Picture, { FIX_PICTURES, Icon, type IconName } from "./Pictures";
import { fixesAsText, type Report, type Verdict, type VerdictFix, type VerdictQuestion, type VerdictStatus } from "@/lib/report";

const MARKS: Record<VerdictStatus, string> = { blocked: "✕", fix: "!", good: "✓", unknown: "–" };

export function StatusMark({ status, label }: { status: VerdictStatus; label: string }) {
  return <span className={`status status-${status}`}><span className="status-mark" aria-hidden="true">{MARKS[status]}</span>{label}</span>;
}

export function CopyButton({ text, children, quiet }: { text: string; children: React.ReactNode; quiet?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setState("copied"); } catch { setState("failed"); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  }
  return <button type="button" onClick={copy} className={quiet ? "button-quiet" : "button-main"}><span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : children}</span></button>;
}

export const SHORT: Record<VerdictQuestion["id"], string> = { reach: "Reach", read: "Read", clear: "Clear", mention: "Mentions" };
export function Questions({ verdict }: { verdict: Verdict }) {
  return <dl className="questions">{verdict.questions.map(q => <div key={q.id} className="question">
    <dt><Icon name={q.id} size={28} /><span aria-hidden="true">{SHORT[q.id]}</span><span className="sr-only">{q.question}</span></dt><dd><StatusMark status={q.status} label={q.label} /></dd>
  </div>)}</dl>;
}

function Pages({ pages }: { pages: string[] }) {
  if (!pages.length) return null;
  const shown = pages.map(url => { const u = new URL(url); return { url, text: u.pathname === "/" ? u.host : u.pathname + u.search }; });
  const items = (list: typeof shown) => <ul className="fix-pages">{list.map(p => <li key={p.url}><a href={p.url} rel="nofollow noreferrer" target="_blank">{p.text}</a></li>)}</ul>;
  return shown.length <= 3 ? items(shown) : <details className="fix-more"><summary>{shown.length} pages affected</summary>{items(shown)}</details>;
}

function Fix({ fix, onDeliberate }: { fix: VerdictFix; onDeliberate?: () => void }) {
  return <li className="fix">
    {FIX_PICTURES[fix.id] && <Picture name={FIX_PICTURES[fix.id]} />}
    <div>
      <h3>{fix.title}</h3>
      {(fix.change || fix.askIfDeliberate) && <div className="fix-actions">
        {fix.change && <CopyButton text={fix.change} quiet>Copy the lines</CopyButton>}
        {fix.askIfDeliberate && <button type="button" className="button-plain" onClick={onDeliberate}>It&apos;s on purpose</button>}
      </div>}
      <details className="fix-how"><summary>How to fix it</summary>
        <p>{fix.detail}</p>
        <Pages pages={fix.pages} />
        {fix.change && <pre tabIndex={0} aria-label="Lines to use"><code>{fix.change}</code></pre>}
      </details>
    </div>
  </li>;
}

const PURPOSES: { id: CrawlerPurpose; icon: IconName; title: string; note: string }[] = [
  { id: "search", icon: "search", title: "AI search", note: "Finds pages to use and link in answers." },
  { id: "user", icon: "user", title: "Opening a page for someone", note: "Some of these may ignore robots.txt." },
  { id: "training", icon: "training", title: "AI training", note: "Blocking these doesn't remove you from AI search." },
];
/** Findings we can turn into a corrected file. */
const READY = new Set(["search-crawlers-blocked", "sitemap-dead-links", "noindex", "canonical-home"]);
const SERVER = { served: "was answered", refused: "was refused", challenged: "was asked to prove it's a person", unclear: "got no clear answer" };
const ACCESS = { allowed: ["good", "Allowed"], partial: ["fix", "Some pages"], blocked: ["blocked", "Blocked"], unknown: ["unknown", "Couldn't check"] } as const;

export default function VerdictReport({ report }: { report: Report }) {
  const { verdict } = report;
  const [hidden, setHidden] = useState<string[]>([]);
  const fixes = verdict.fixes.filter(f => !hidden.includes(f.id));
  return <article className="verdict">
    <p className="verdict-site">{report.domain}, checked {new Date(report.crawledAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. {report.pagesCrawled} {report.pagesCrawled === 1 ? "page" : "pages"} read.</p>
    <h1>{verdict.headline}</h1>
    <AccessMap rows={rowsFrom(verdict.crawlers, verdict.server)} read={statusOf(verdict, "read")} clear={statusOf(verdict, "clear")} />
    <section aria-label="What we checked"><Questions verdict={verdict} /></section>

    {verdict.fixes.length > 0 && <section aria-labelledby="fixes-title" className="fixes">
      <div className="fixes-head"><h2 id="fixes-title">What to fix</h2>{fixes.length > 0 && <CopyButton text={fixesAsText({ ...report, verdict: { ...verdict, fixes } })}>{fixes.length === 1 ? "Copy this fix" : "Copy all fixes"}</CopyButton>}</div>
      {fixes.length > 0 && <p className="fixes-note">Paste into Claude, Cursor or a message to your developer, or <a href="/connect">connect your AI</a>.{fixes.some(f => READY.has(f.id)) && <> We can also <a href={`/fix?site=${encodeURIComponent(report.domain)}`}>get the change ready for you</a>.</>}</p>}
      <ol>{fixes.map(fix => <Fix key={fix.id} fix={fix} onDeliberate={() => setHidden(ids => [...ids, fix.id])} />)}</ol>
      {hidden.length > 0 && <p className="fixes-hidden">{hidden.length === 1 ? "One item" : `${hidden.length} items`} hidden as deliberate. <button type="button" className="button-plain" onClick={() => setHidden([])}>Show again</button></p>}
    </section>}

    <div className="more">
      {verdict.working.length > 0 && <details><summary><Icon name="tick" />What&apos;s working</summary><ul className="plain-list">{verdict.working.map(w => <li key={w}>{w}</li>)}</ul></details>}
      {verdict.tips.length > 0 && <details><summary><Icon name="idea" />Worth a look</summary><p>Optional. These don&apos;t affect the result.</p><ul className="plain-list">{verdict.tips.map(t => <li key={t.id}>{t.text}</li>)}</ul></details>}
      <details><summary><Icon name="reach" />Every AI crawler</summary>
        {PURPOSES.map(purpose => <section key={purpose.id} className="crawlers"><h3><Icon name={purpose.icon} size={20} />{purpose.title}</h3><p>{purpose.note}</p>
          <ul>{verdict.crawlers.filter(c => c.purpose === purpose.id).map(c => <li key={c.token}><span>{c.label} <code>{c.token}</code></span><StatusMark status={ACCESS[c.access][0]} label={ACCESS[c.access][1]} /></li>)}</ul></section>)}
      </details>
      <details><summary><Icon name="search" />How we checked</summary>
        <dl className="answers">{verdict.questions.map(q => <div key={q.id}><dt>{q.question}</dt><dd>{q.answer}</dd></div>)}</dl>
        <p>We read robots.txt, the sitemap and up to 10 pages, without running scripts. That is close to how many AI crawlers read a site, but it isn&apos;t the whole site.</p>
        {verdict.server ? <><p>We also asked for the homepage using these names, while saying it was us:</p>
          <ul className="plain-list">{verdict.server.names.map(n => <li key={n.token}><code>{n.token}</code> {SERVER[n.answer]}</li>)}</ul></> : <p>We didn&apos;t test how the server treats crawlers&apos; names this time.</p>}
        <p>A firewall can still treat the real crawlers differently, because it can see their address. <a href="/visits">Your server log shows for certain</a>.</p>
        <h3>Pages read</h3><ul className="plain-list">{verdict.pagesRead.map(p => <li key={p}><a href={p} rel="nofollow noreferrer" target="_blank">{p}</a></li>)}</ul>
        {verdict.pagesFailed.length > 0 && <><h3>Pages we couldn&apos;t read</h3><ul className="plain-list">{verdict.pagesFailed.map(p => <li key={p.url}>{p.url}: {p.reason}.</li>)}</ul></>}
        <p><a href="/onboarding">How it works</a>. Developers can get the <a href={`/api/audit/${encodeURIComponent(report.domain)}`} rel="nofollow">full evidence as JSON</a> for an hour after a check.</p>
      </details>
    </div>
  </article>;
}
