"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Picture, { type PictureName } from "./Pictures";
import WatchMentions from "./WatchMentions";
import WatchVisits from "./WatchVisits";
import { CopyButton, StatusMark } from "./Verdict";
import type { VerdictStatus } from "@/lib/report";
import type { WatchView } from "@/lib/watch";

const STEPS: [PictureName, string][] = [["gate-open", "We check the site every day or week"], ["change", "We compare it with last time"], ["alert", "You hear only when something breaks"]];
const SAVED = "llmscore_watched";
interface Saved { token: string; domain: string }
/** Kept in this browser only, so your private pages are easy to find again here. */
const saved = {
  read(): Saved[] { try { const list = JSON.parse(localStorage.getItem(SAVED) ?? "[]"); return Array.isArray(list) ? list.filter(s => typeof s?.token === "string" && typeof s?.domain === "string") : []; } catch { return []; } },
  write(list: Saved[]) { try { localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 30))); } catch { /* Private browsing. The link still works. */ } },
  add(s: Saved) { this.write([s, ...this.read().filter(o => o.token !== s.token)]); },
  remove(token: string) { this.write(this.read().filter(o => o.token !== token)); },
};
export async function call<T>(path: string, token: string | null, method = "GET", data?: object): Promise<T> {
  const res = await fetch(path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data ? { "content-type": "application/json" } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? "We lost the connection. Check you're online, then try again.");
  return out as T;
}
const said = (error: unknown) => error instanceof Error && error.name !== "TypeError" ? error.message : "We lost the connection. Check you're online, then try again.";
const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const time = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const MAIL: Record<string, string> = { sent: "We've sent you an email. Open it and confirm to start alerts.", confirmed: "Alerts already go to that address.", off: "We can't send emails just now, so alerts will show on this page only.", failed: "The email didn't send. Try again in a few minutes." };

export default function WatchPage() {
  const [mode, setMode] = useState<"start" | "open" | "stop" | "wait">("wait"), [token, setToken] = useState(""), [problem, setProblem] = useState("");
  const [mine, setMine] = useState<Saved[]>([]);
  const read = useCallback(() => {
    const hash = location.hash.slice(1); setMine(saved.read()); setProblem("");
    if (!hash) return setMode("start");
    if (location.search === "?confirm") {
      setMode("wait");
      call<{ token: string }>("/api/watch/confirm", hash, "POST", {}).then(r => { history.replaceState(null, "", `/watch#${r.token}`); setToken(r.token); setMode("open"); }).catch(e => { history.replaceState(null, "", "/watch"); setProblem(said(e)); setMode("start"); });
      return;
    }
    setToken(hash); setMode(location.search === "?stop" ? "stop" : "open");
  }, []);
  useEffect(() => { read(); addEventListener("hashchange", read); return () => removeEventListener("hashchange", read); }, [read]);
  const go = (t: string) => { history.pushState(null, "", `/watch${t ? `#${t}` : ""}`); read(); scrollTo(0, 0); };

  if (mode === "wait") return <main className="reading"><h1>Watch a site</h1><p role="status">One moment.</p></main>;
  if (mode === "stop") return <Stop token={token} />;
  if (mode === "open") return <Watched key={token} token={token} back={() => go("")} />;
  return <main className="reading">
    <h1>Know when AI search gets shut out</h1>
    <p className="lead">A release or a firewall change can hide a site overnight. We&apos;ll keep checking and tell you.</p>
    {problem && <p role="alert" className="visits-error">{problem}</p>}
    <Start open={go} />
    {mine.length > 0 && <><h2>Sites watched on this device</h2><ul className="watch-mine">{mine.map(s => <li key={s.token}><button type="button" className="link-button" onClick={() => go(s.token)}>{s.domain}</button></li>)}</ul></>}
    <h2>How it works</h2>
    <ol className="tiles steps">{STEPS.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ol>
    <p>We email when AI search is blocked, a page goes missing or an old fault comes back. We check twice first.</p>
  </main>;
}

function Start({ open }: { open: (token: string) => void }) {
  const [site, setSite] = useState(""), [email, setEmail] = useState(""), [often, setOften] = useState("daily"), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  useEffect(() => { setSite(new URLSearchParams(location.search).get("site") ?? ""); }, []);
  return <form className="watch-form" onSubmit={async e => { e.preventDefault(); setBusy(true); setProblem(""); try { const r = await call<{ token: string; domain: string; email: string | null }>("/api/watch", null, "POST", { site, frequency: often, ...(email.trim() ? { email } : {}) }); saved.add({ token: r.token, domain: r.domain }); try { if (r.email) sessionStorage.setItem("llmscore_mail", MAIL[r.email] ?? r.email); } catch { /* Shown as a hint only. */ } open(r.token); } catch (err) { setProblem(said(err)); setBusy(false); } }}>
    <label htmlFor="watch-site">Website address</label>
    <input id="watch-site" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} required placeholder="yourdomain.com" value={site} onChange={e => setSite(e.target.value)} />
    <label htmlFor="watch-email">Email for alerts <span className="soft">(optional)</span></label>
    <input id="watch-email" type="email" autoComplete="email" placeholder="you@yourdomain.com" value={email} onChange={e => setEmail(e.target.value)} />
    <Often value={often} set={setOften} />
    <button type="submit" className="button-main" disabled={busy || !site.trim()}>{busy ? "Starting" : "Watch this site"}</button>
    {problem && <p role="alert" className="visits-error">{problem}</p>}
  </form>;
}
const Often = ({ value, set, disabled }: { value: string; set: (v: string) => void; disabled?: boolean }) => <fieldset className="often" disabled={disabled}><legend>Check it</legend>{["daily", "weekly"].map(o => <label key={o}><input type="radio" name="often" value={o} checked={value === o} onChange={() => set(o)} />{o === "daily" ? "Every day" : "Every week"}</label>)}</fieldset>;

function Stop({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "done" | string>("ask");
  if (state === "done") return <main className="reading"><h1>Alerts stopped</h1><p>We won&apos;t send you any more emails about this site.</p><p><a href="/watch">Watch another site</a></p></main>;
  return <main className="reading"><h1>Stop these alerts?</h1><p className="lead">You&apos;ll get no more emails about this site.</p>
    <button type="button" className="button-main" onClick={() => call(`/api/watch/stop?t=${encodeURIComponent(token)}`, null, "POST").then(() => setState("done")).catch(e => setState(said(e)))}>Stop the emails</button>
    {state !== "ask" && <p role="alert" className="visits-error">{state}</p>}</main>;
}

function Watched({ token, back }: { token: string; back: () => void }) {
  const [view, setView] = useState<WatchView | null>(null), [problem, setProblem] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [email, setEmail] = useState(""), [link, setLink] = useState(""), [mentionNote, setMentionNote] = useState("");
  const tries = useRef(0);
  const load = useCallback(async () => { const v = await call<WatchView>("/api/watch", token); setView(v); saved.add({ token, domain: v.domain }); return v; }, [token]);
  useEffect(() => {
    setLink(`${location.origin}/watch#${token}`);
    try { const mail = sessionStorage.getItem("llmscore_mail"); if (mail) { setNote(mail); sessionStorage.removeItem("llmscore_mail"); } } catch { /* A hint only. */ }
    load().catch(e => { setProblem(said(e)); saved.remove(token); });
  }, [load, token]);
  // The first check runs straight away, so look again until it lands.
  const waiting = !!view && !problem && (!view.lastRun || !!view.mentions && !view.mentions.answers && !view.mentions.note);
  useEffect(() => { if (!waiting) return; const timer = setInterval(() => { if (++tries.current > 45) clearInterval(timer); else load().catch(() => {}); }, 4000); return () => clearInterval(timer); }, [waiting, load]);
  const act = async (work: () => Promise<unknown>) => { setBusy(true); setNote(""); try { await work(); await load(); } catch (e) { setNote(said(e)); } finally { setBusy(false); } };

  if (problem) return <main className="reading"><h1>We can&apos;t open this</h1><p className="lead">{problem}</p><button type="button" className="button-main" onClick={back}>Watch a site</button></main>;
  if (!view) return <main className="reading"><h1>Watched site</h1><p role="status">Loading.</p></main>;
  const status = (view.problem && view.lastRun ? "unknown" : view.status) as VerdictStatus | null;
  return <main className="reading watched">
    <h1>{view.domain}</h1>
    {status ? <div className="watched-now"><StatusMark status={status} label={view.problem ?? view.headline ?? ""} /><p>Checked {time(view.lastRun!)}. Next check {time(view.nextRun)}.</p></div>
      : <p role="status" className="watched-now">{view.problem ?? "Running the first check. This takes up to a minute."}</p>}
    {note && <p role="status" className="watch-note">{note}</p>}
    <div className="watched-actions"><a className="button-main" href={`/report/${encodeURIComponent(view.domain)}`}>{view.fixes ? "See what to fix" : "See the full check"}</a>
      <button type="button" className="button-quiet" disabled={busy} onClick={() => act(async () => { const r = await call<{ started: boolean }>("/api/watch/check", token, "POST", {}); setNote(r.started ? "Checking now. The result will be here within a minute." : "We checked less than five minutes ago."); if (r.started) setTimeout(() => load().catch(() => {}), 25_000); })}>Check now</button></div>

    <h2>What changed</h2>
    {view.checks.length > 1 && <ol className="watch-strip" aria-label="Recent checks, oldest first">{[...view.checks].reverse().map(c => <li key={c.at} className={`strip-${c.status}`} title={`${time(c.at)}: ${c.headline}`}><span className="sr-only">{day(c.at)}: {c.headline}</span></li>)}</ol>}
    {view.events.length ? <ul className="watch-events">{view.events.map(e => <li key={e.at}><p className="soft">{day(e.at)}{e.emailed ? ", emailed to you" : ""}</p><ul>{e.changes.map(c => <li key={c.id} className={`change-${c.kind}`}><StatusMark status={c.kind === "better" ? "good" : c.urgent ? "blocked" : "fix"} label={c.kind === "better" ? "Better" : c.urgent ? "Broke" : "New"} /><div><p>{c.text}</p>{c.pages.length > 0 && <ul className="fix-pages">{c.pages.map(p => <li key={p}><a href={p} rel="nofollow noreferrer">{p}</a></li>)}</ul>}</div></li>)}</ul></li>)}</ul>
      : <p>{view.checks.length > 1 ? "Nothing has changed since you started." : "Nothing to compare yet. Changes will show here after the next check."}</p>}

    <h2>Real AI visits</h2>
    <WatchVisits visits={view.visits} address={view.visitsAddress} />

    <h2>Does AI mention you?</h2>
    {mentionNote && <p role="alert" className="visits-error">{mentionNote} {/sign in/i.test(mentionNote) && <a href={`/signin?callbackUrl=${encodeURIComponent("/watch")}`}>Sign in</a>}</p>}
    <WatchMentions mentions={view.mentions} domain={view.domain} busy={busy} save={data => { setBusy(true); setMentionNote(""); call("/api/watch/mentions", token, "POST", data).then(load).then(() => { tries.current = 0; }).catch(e => setMentionNote(said(e))).finally(() => setBusy(false)); }} stop={() => void act(() => call("/api/watch/mentions", token, "DELETE"))} />

    <h2>Alerts</h2>
    {view.email ? <p>{view.emailConfirmed ? <>Emails go to <strong>{view.email}</strong>.</> : <>Waiting for you to confirm <strong>{view.email}</strong>. Check your inbox.</>} <button type="button" className="link-button" disabled={busy} onClick={() => act(() => call("/api/watch", token, "PATCH", { email: null }))}>{view.emailConfirmed ? "Stop emails" : "Use a different address"}</button></p>
      : <form className="watch-email" onSubmit={e => { e.preventDefault(); void act(async () => { const r = await call<{ email: string }>("/api/watch", token, "PATCH", { email }); setNote(MAIL[r.email] ?? r.email); }); }}><label htmlFor="alert-email">Email me when something breaks</label><div><input id="alert-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /><button type="submit" className="button-main" disabled={busy}>Turn on</button></div></form>}
    <Often value={view.frequency} disabled={busy} set={f => void act(() => call("/api/watch", token, "PATCH", { frequency: f }))} />

    <h2>Keep this page</h2>
    <p>Bookmark it, or save the link. Anyone with the link can see and change this page.</p>
    <CopyButton text={link}>Copy the private link</CopyButton>
    <p className="watch-end"><button type="button" className="link-button" disabled={busy} onClick={() => { if (!confirm(`Stop watching ${view.domain} and delete its history?`)) return; setBusy(true); call("/api/watch", token, "DELETE").then(() => { saved.remove(token); back(); }).catch(e => { setNote(said(e)); setBusy(false); }); }}>Stop watching and delete the history</button></p>
  </main>;
}
