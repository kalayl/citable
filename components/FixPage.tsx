"use client";
import { useCallback, useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { CopyButton } from "./Verdict";

type Line = { kind: "same" | "out" | "in"; text: string };
interface Site { domain: string; headline: string; fixes: { id: string; title: string }[]; robots: { text: string; lines: Line[] } | null }
interface Repo { name: string; private: boolean; likely: boolean }
interface Shown { changes: { path: string; title: string; why: string; ask: boolean; lines: Line[] }[]; left: { title: string; detail: string }[] }
const LOST = "We lost the connection. Check you're online, then try again.";
async function get<T>(path: string, data?: object): Promise<T> {
  const res = await fetch(path, data ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : {}).catch(() => { throw new Error(LOST); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error ?? LOST), { status: res.status });
  return out;
}
const Diff = ({ lines }: { lines: Line[] }) => <pre className="diff" tabIndex={0} aria-label="What changes"><code>{lines.map((l, i) => <span key={i} className={`diff-${l.kind}`}><span className="sr-only">{l.kind === "out" ? "Removed: " : l.kind === "in" ? "Added: " : ""}</span><span aria-hidden="true">{l.kind === "out" ? "- " : l.kind === "in" ? "+ " : "  "}</span>{l.text}{"\n"}</span>)}</code></pre>;

export default function FixPage() {
  const [address, setAddress] = useState(""), [site, setSite] = useState<Site | null>(null), [busy, setBusy] = useState(""), [problem, setProblem] = useState("");
  const [repos, setRepos] = useState<Repo[] | null>(null), [repo, setRepo] = useState(""), [plan, setPlan] = useState<Shown | null>(null), [ticked, setTicked] = useState<string[]>([]), [done, setDone] = useState("");
  const work = useCallback(async (label: string, job: () => Promise<void>) => { setBusy(label); setProblem(""); try { await job(); } catch (e) { setProblem((e as Error).message); if ((e as { status?: number }).status === 401) { setRepos(null); setPlan(null); } } finally { setBusy(""); } }, []);
  const open = useCallback((a: string) => work("site", async () => { setPlan(null); setSite(await get<Site>(`/api/repair?site=${encodeURIComponent(a)}`)); }), [work]);
  useEffect(() => {
    const asked = new URLSearchParams(location.search), a = asked.get("site"); if (!a) return;
    setAddress(a); void open(a);
    if (asked.has("connected")) { history.replaceState(null, "", `/fix?site=${encodeURIComponent(a)}`); void get<{ repos: Repo[] }>(`/api/repair/repos?site=${encodeURIComponent(a)}`).then(r => { setRepos(r.repos); setRepo(r.repos.find(x => x.likely)?.name ?? ""); }).catch(e => setProblem(e.message)); }
  }, [open]);
  const connect = (scope: string) => signIn("github", { redirectTo: `/fix?site=${encodeURIComponent(site!.domain)}&connected` }, { scope: `read:user user:email ${scope}` });

  return <>
    <form className="watch-form" onSubmit={e => { e.preventDefault(); history.replaceState(null, "", `/fix?site=${encodeURIComponent(address.trim())}`); setDone(""); void open(address.trim()); }}>
      <label htmlFor="fix-site">Website address</label><input id="fix-site" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} required placeholder="yourdomain.com" value={address} onChange={e => setAddress(e.target.value)} /><button type="submit" className="button-main" disabled={busy === "site" || !address.trim()}>{busy === "site" ? "Checking" : "Find the fixes"}</button>
    </form>
    {problem && <p role="alert" className="visits-error">{problem}</p>}
    {site && <section className="fix-ready" aria-label="Fixes">
      <h2>{site.fixes.length ? site.headline : `Nothing to fix on ${site.domain}`}</h2>
      {site.robots && <><h3>Your corrected robots.txt</h3><p>It lets AI search in and changes nothing for other crawlers.</p><Diff lines={site.robots.lines} /><CopyButton text={site.robots.text}>Copy the whole file</CopyButton></>}
      {site.fixes.length > 0 && !done && <>
        <h2>Put it on GitHub</h2>
        {!repos ? <><p>We&apos;ll find the files, show you the change and open a pull request. Nothing goes live until you merge it.</p>
          <div className="watched-actions"><button type="button" className="button-main" onClick={() => connect("public_repo")}>Connect a public repository</button><button type="button" className="button-quiet" onClick={() => connect("repo")}>It&apos;s private</button></div>
          <p className="soft q-note">GitHub will ask you to let us write to your repositories, which is broader than we need. We only add a branch when you ask, and we drop the connection after an hour.</p></>
        : <form className="watch-form" onSubmit={e => { e.preventDefault(); void work("plan", async () => { const p = await get<Shown>("/api/repair/plan", { site: site.domain, repo }); setPlan(p); setTicked(p.changes.filter(c => !c.ask).map(c => c.path)); }); }}>
          <label htmlFor="fix-repo">Repository for {site.domain}</label>
          <input id="fix-repo" list="fix-repos" required autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="owner/name" value={repo} onChange={e => { setRepo(e.target.value); setPlan(null); }} /><datalist id="fix-repos">{repos.map(r => <option key={r.name} value={r.name}>{r.private ? "Private" : "Public"}</option>)}</datalist>
          <button type="submit" className="button-main" disabled={!!busy || !repo.trim()}>{busy === "plan" ? "Looking" : "Show the change"}</button></form>}
        {plan && <section aria-label="The change">
          {plan.changes.map(c => <div key={c.path} className="fix-file"><label><input type="checkbox" checked={ticked.includes(c.path)} onChange={e => setTicked(t => e.target.checked ? [...t, c.path] : t.filter(p => p !== c.path))} /><code>{c.path}</code></label><p>{c.why}</p><Diff lines={c.lines} /></div>)}
          {plan.changes.length > 0 && <button type="button" className="button-main" disabled={!!busy || !ticked.length} onClick={() => work("open", async () => { const r = await get<{ url: string }>("/api/repair/open", { site: site.domain, repo, paths: ticked }); setDone(r.url); setPlan(null); })}>{busy === "open" ? "Opening" : "Open the pull request"}</button>}
          {plan.left.length > 0 && <><h3>{plan.changes.length ? "Still to do by hand" : "We can't prepare these"}</h3><ul className="plain-list">{plan.left.map(l => <li key={l.title}><strong>{l.title}.</strong> {l.detail}</li>)}</ul></>}
        </section>}
      </>}
      {done && <><h2>It&apos;s ready to approve</h2><p>Look it over, then merge it on GitHub.</p><p><a className="button-main" href={done}>See the pull request</a></p></>}
    </section>}
  </>;
}
