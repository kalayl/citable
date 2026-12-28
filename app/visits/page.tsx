import Picture, { type PictureName } from "@/components/Pictures";
import VisitCheck from "@/components/VisitCheck";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/visits", "Which AI visits were real?", "Anyone can copy an AI crawler's name. Open your server log to see which visits really came from ChatGPT, Claude, Perplexity and Google, and what your server gave them.");

const STEPS: [PictureName, string][] = [["log", "Your log is read here, on your device"], ["real", "Each address is checked against the company's own list"], ["gate-mixed", "See who was real and who your server turned away"]];
export default function VisitsPage() {
  return <main className="reading">
    <h1>Which AI visits were real?</h1>
    <p className="lead">Anyone can copy a crawler&apos;s name. Your server log shows who really came, and whether your firewall let them in.</p>
    <VisitCheck />
    <h2>How it works</h2>
    <ol className="tiles steps">{STEPS.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ol>
    <h2>Where to find your log</h2>
    <div className="more">
      <details><summary>Nginx or Apache</summary><p>Look for <code>access.log</code> in <code>/var/log/nginx</code>, <code>/var/log/apache2</code> or <code>/var/log/httpd</code>.</p></details>
      <details><summary>cPanel</summary><p>Open Metrics, then Raw Access, and download the file for your domain.</p></details>
      <details><summary>Any other host</summary><p>Look for access logs, request logs or log exports. Or ask your host for a week of access logs, with visitor addresses and user agents.</p></details>
    </div>
    <p>Your AI can do this too. <a href="/connect">Connect it</a>, then give it the log.</p>
  </main>;
}
