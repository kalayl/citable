import Picture, { type PictureName } from "@/components/Pictures";
import { CopyButton } from "@/components/Verdict";
import { pageMetadata, SITE_URL } from "@/lib/page-metadata";

export const metadata = pageMetadata("/connect", "Use LLMScore from your AI", "Connect Claude, ChatGPT, Cursor or any other assistant that supports MCP, and ask it to check and fix your website.");

const ADDRESS = `${SITE_URL}/mcp`;
const ASKS = ["Check yourdomain.com with LLMScore and help me fix what it finds.", "Compare yourdomain.com with theirdomain.com using LLMScore.", "Use LLMScore to compare how yourdomain.com and theirdomain.com answer the questions our customers ask.", "Here is my server log. Use LLMScore to see which AI visits were real.", "Test this robots.txt with LLMScore before I publish it.", "Use LLMScore to check that our new version won't hide anything from AI search.", "Watch yourdomain.com every day with LLMScore."];
const CAN: [PictureName, string][] = [["gate-mixed", "Check a website"], ["versus", "Compare two"], ["readable", "Read a page as a crawler does"], ["question", "Find a site's answer to a question"], ["versus", "Find what a rival answers better"], ["real", "Prove which AI visits were real"], ["robots-test", "Test a robots.txt before it goes live"], ["page-test", "Test a page before it goes live"], ["halt", "Check a release before launch"], ["alert", "Watch a site for changes"], ["answers", "Track who AI names"], ["explain", "Explain any check"]];
const APPS = [
  { name: "Claude, ChatGPT and other apps", how: "Add a custom connector and paste the address above. No sign-in is needed.", code: null },
  { name: "Claude Code", how: "Run this in your terminal.", code: `claude mcp add --transport http llmscore ${ADDRESS}` },
  { name: "Cursor", how: "Add this to .cursor/mcp.json.", code: JSON.stringify({ mcpServers: { llmscore: { url: ADDRESS } } }, null, 2) },
];

export default function ConnectPage() {
  return <main className="reading">
    <h1>Use LLMScore from your AI</h1>
    <div className="aside"><Picture name="assistant" /><p>Your assistant checks the site, then helps you fix it.</p></div>

    <h2>Connect it</h2>
    <div className="address"><code>{ADDRESS}</code><CopyButton text={ADDRESS}>Copy the address</CopyButton></div>
    <div className="more">{APPS.map((app, i) => <details key={app.name} open={i === 0}><summary>{app.name}</summary><p>{app.how}</p>{app.code && <><pre tabIndex={0}><code>{app.code}</code></pre><CopyButton text={app.code} quiet>Copy</CopyButton></>}</details>)}</div>

    <h2>Then ask</h2>
    <ul className="asks">{ASKS.map(ask => <li key={ask}><p>{ask}</p><CopyButton text={ask} quiet>Copy</CopyButton></li>)}</ul>

    <h2>What it adds to your AI</h2>
    <ul className="tiles">{CAN.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ul>
    <p>An assistant can read a page, but it can&apos;t see how your server treats crawlers, prove who visited or test a change first. It never changes your site. Changes are made by you, or by your assistant with your say-so.</p>
  </main>;
}
