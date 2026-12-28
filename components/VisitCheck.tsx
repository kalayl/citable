"use client";
import { useEffect, useRef, useState } from "react";
import { StatusMark } from "./Verdict";
import { Icon } from "./Pictures";
import { addressKey, readLine, summariseVisits, type AddressAnswer, type Visit, type VisitorSummary, type VisitReport } from "@/lib/visits";

const MAX_VISITS = 200_000, MAX_ADDRESSES = 5000;
const LABEL = { blocked: "Turned away", fix: "To fix", good: "Good", unknown: "Note" } as const;

/** Reads a file of any size a piece at a time, so a large log doesn't fill the device's memory. */
async function readLog(source: File | string, onLines: (n: number) => void): Promise<{ visits: Visit[]; lines: number }> {
  const visits: Visit[] = []; let lines = 0, rest = "";
  const take = (text: string) => { const parts = (rest + text).split(/\r?\n/); rest = parts.pop()!.slice(-20_000); for (const line of parts) { if (!line.trim()) continue; lines++; const visit = visits.length < MAX_VISITS ? readLine(line) : null; if (visit) visits.push(visit); } onLines(lines); };
  if (typeof source === "string") take(source);
  else {
    let bytes: ReadableStream<Uint8Array> = source.stream();
    if (/\.gz$/i.test(source.name)) bytes = bytes.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
    const reader = bytes.getReader(), decoder = new TextDecoder();
    for (let step = await reader.read(); !step.done; step = await reader.read()) take(decoder.decode(step.value, { stream: true }));
  }
  take("\n");
  return { visits, lines };
}

function Row({ v }: { v: VisitorSummary }) {
  const real = v.real + v.viaProxy, part = (n: number) => `${(n / v.requests) * 100}%`;
  const got = [[v.got.page, "got the page"], [v.got.refused, "refused"], [v.got.failed, "server error"], [v.got.missing, "page not found"]].filter(([n]) => n);
  return <li className="visitor">
    <p className="visitor-name">{v.label} <code>{v.token}</code></p>
    <div className="visitor-bar" aria-hidden="true"><span className="bar-real" style={{ inlineSize: part(real - v.got.refused) }} /><span className="bar-refused" style={{ inlineSize: part(v.got.refused) }} /><span className="bar-fake" style={{ inlineSize: part(v.notListed) }} /></div>
    <p className="visitor-count">{[real && `${real} real${v.viaProxy ? ", as reported by your proxy" : ""}`, v.notListed && `${v.notListed} not on the company's list`, v.unproven && `${v.unproven} couldn't be checked`].filter(Boolean).join(". ")}.{got.length > 0 && ` The real ones: ${got.map(([n, what]) => `${n} ${what}`).join(", ")}.`}</p>
    {v.refusedPages.length > 0 && <details className="fix-more"><summary>Pages refused</summary><ul className="fix-pages">{v.refusedPages.map(p => <li key={p}><code>{p}</code></li>)}</ul></details>}
  </li>;
}

export default function VisitCheck() {
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy"; lines: number } | { kind: "error"; text: string } | { kind: "done"; report: VisitReport; name: string }>({ kind: "idle" });
  const [text, setText] = useState(""), [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null), result = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state.kind === "done") result.current?.focus(); }, [state.kind]);

  async function run(source: File | string) {
    setState({ kind: "busy", lines: 0 });
    try {
      const { visits, lines } = await readLog(source, n => setState({ kind: "busy", lines: n }));
      const visitors = [...new Map(visits.flatMap(v => v.addresses.map(address => [addressKey(v.token, address), { token: v.token, address }] as const))).values()].slice(0, MAX_ADDRESSES);
      let answers: Record<string, AddressAnswer> = {};
      if (visitors.length) {
        const res = await fetch("/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitors }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return setState({ kind: "error", text: body.error ?? "The check didn't finish. Try again in a few minutes." });
        answers = body.answers;
      }
      setState({ kind: "done", report: summariseVisits(visits, answers, lines), name: typeof source === "string" ? "the text you pasted" : source.name });
    } catch { setState({ kind: "error", text: "We couldn't read that file. Use a plain text log, or one ending in .gz." }); }
  }

  if (state.kind === "done") {
    const { report } = state;
    return <section className="visits-result" aria-labelledby="visits-title">
      <h2 id="visits-title" ref={result} tabIndex={-1}>{report.headline}</h2>
      <p className="fixes-note">{report.lines.toLocaleString("en-GB")} lines read from {state.name}.</p>
      {report.findings.length > 0 && <ul className="visits-findings">{report.findings.map(f => <li key={f.text}><StatusMark status={f.status} label={LABEL[f.status]} /><p>{f.text}</p></li>)}</ul>}
      {report.visitors.length > 0 ? <>
        <p className="visits-key" aria-hidden="true"><span><i className="bar-real" />Real</span><span><i className="bar-refused" />Real, refused</span><span><i className="bar-fake" />Not on the list</span></p>
        <ul className="visitors">{report.visitors.map(v => <Row key={v.token} v={v} />)}</ul>
      </> : <p>Each line needs the visitor&apos;s name, often called the user agent. If yours has none, ask your host for the combined log format.</p>}
      <p><button type="button" className="button-quiet" onClick={() => { setText(""); setState({ kind: "idle" }); }}>Check another log</button></p>
    </section>;
  }
  const busy = state.kind === "busy";
  return <div className="visits-form">
    <div className={`drop${over ? " drop-over" : ""}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const file = e.dataTransfer.files[0]; if (file && !busy) void run(file); }}>
      <Icon name="read" size={32} />
      <button type="button" className="button-main" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Reading…" : "Choose your log file"}</button>
      <input ref={input} type="file" hidden aria-label="Log file" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void run(file); }} />
      <p><Icon name="shield" size={18} />The file stays on your device. We&apos;re only sent the addresses that used a crawler&apos;s name, and we don&apos;t keep them.</p>
    </div>
    <details className="fix-how"><summary>Or paste some lines</summary>
      <label className="sr-only" htmlFor="log-text">Log lines</label>
      <textarea id="log-text" rows={6} value={text} onChange={e => setText(e.target.value)} spellCheck={false} />
      <button type="button" className="button-quiet" disabled={busy || !text.trim()} onClick={() => void run(text)}>Check these lines</button>
    </details>
    <p role="status" className="visits-status">{busy && state.lines > 0 ? `${state.lines.toLocaleString("en-GB")} lines read` : ""}</p>
    {state.kind === "error" && <p role="alert" className="visits-error">{state.text}</p>}
  </div>;
}
