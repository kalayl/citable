"use client";
import { CopyButton } from "./Verdict";
import { cronLine, workerCode } from "@/lib/visit-setup";
import type { Tracked } from "@/lib/visit-tracking";

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const n = (x: number) => x.toLocaleString("en-GB");
function Connect({ address }: { address: string }) {
  return <div className="more">
    <details><summary>Vercel</summary><ol><li>In your team&apos;s settings, open Drains and add one for logs.</li><li>Choose this website&apos;s project and its production logs.</li><li>Choose a custom address and paste this one.</li></ol>
      <pre tabIndex={0}><code>{address}</code></pre><CopyButton text={address} quiet>Copy the address</CopyButton><p>It needs a paid Vercel plan, and Vercel charges for the amount sent.</p></details>
    <details><summary>Cloudflare</summary><ol><li>Create a Worker and paste this in.</li><li>Add a route for your website, such as <code>yourdomain.com/*</code>.</li></ol>
      <pre tabIndex={0} className="tall"><code>{workerCode(address)}</code></pre><CopyButton text={workerCode(address)} quiet>Copy the Worker</CopyButton><p>Only visits that use an AI crawler&apos;s name are sent.</p></details>
    <details><summary>Your own server</summary><p>Add this line to the server&apos;s cron. It sends yesterday&apos;s AI visits each morning. Change the path if your log is somewhere else.</p>
      <pre tabIndex={0}><code>{cronLine(address)}</code></pre><CopyButton text={cronLine(address)} quiet>Copy the line</CopyButton></details>
  </div>;
}
export default function WatchVisits({ visits, address }: { visits: Tracked; address: string }) {
  if (!visits.lastHeard) return <><p>Connect your website once to see which AI crawlers really come, and whether your server lets them in.</p><Connect address={address} /></>;
  const most = Math.max(1, ...visits.days.map(d => d.real)), total = visits.days.reduce((s, d) => s + d.real, 0), refused = visits.days.reduce((s, d) => s + d.refused, 0);
  return <>
    {visits.visitors.length === 0 ? <p>Connected. No AI crawler has come yet.</p> : <>
      <p><strong>{n(total)}</strong> real {total === 1 ? "visit" : "visits"} in 30 days{refused > 0 && <>, and your server refused <strong>{n(refused)}</strong></>}.</p>
      <div className="visit-chart" role="img" aria-label={`Real AI visits each day for 30 days. The busiest day had ${n(most)}.`}>
        <ol aria-hidden="true">{visits.days.map(d => <li key={d.day} title={`${day(d.day)}: ${d.real} real, ${d.refused} refused`}><span className="bar-refused" style={{ blockSize: `${(d.refused / most) * 100}%` }} /><span className="bar-real" style={{ blockSize: `${((d.real - d.refused) / most) * 100}%` }} /></li>)}</ol>
        <p aria-hidden="true"><span>{day(visits.days[0].day)}</span><span>Today</span></p>
      </div>
      <p className="visits-key" aria-hidden="true"><span><i className="bar-real" />Let in</span><span><i className="bar-refused" />Refused</span></p>
      <table className="compare-table visit-table"><thead><tr><th scope="col">Crawler</th><th scope="col">Real</th><th scope="col">Refused</th></tr></thead>
        <tbody>{visits.visitors.map(v => <tr key={v.token}><th scope="row">{v.label}{(v.otherName > 0 || v.refusedPages.length > 0) && <span className="soft">{v.otherName > 0 && `${n(v.otherName)} more used its name but weren't on its list.`}{v.refusedPages.length > 0 && ` Refused at ${v.refusedPages.slice(0, 3).join(", ")}.`}</span>}</th><td>{n(v.real)}</td><td className={v.refused ? "visits-error" : undefined}>{n(v.refused)}</td></tr>)}</tbody></table>
    </>}
    <details className="fix-more"><summary>Connection</summary><Connect address={address} /></details>
  </>;
}
