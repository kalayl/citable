import { Icon } from "@/components/Pictures";
import { pageMetadata, SUPPORT_EMAIL } from "@/lib/page-metadata";

export const metadata = pageMetadata("/bot", "LLMScoreBot, our crawler", "What LLMScoreBot reads, when it visits and how to block it.");

export default function BotPage() {
  return <main className="reading">
    <h1>LLMScoreBot, our crawler</h1>
    <p className="lead">If you saw LLMScoreBot in your server logs, someone used LLMScore to check whether AI search can read your site.</p>
    <ul className="facts">
      <li><Icon name="read" size={28} /><div><h2>What it reads</h2><p>robots.txt, llms.txt, your sitemap and up to 10 public pages. It also tests a few links and images. It never signs in, runs scripts or fills in forms.</p></div></li>
      <li><Icon name="time" size={28} /><div><h2>When it visits</h2><p>When someone asks for a check, or on a signed-in user&apos;s schedule. Results are reused for up to an hour.</p></div></li>
      <li><Icon name="shield" size={28} /><div><h2>How to block it</h2><p>Block this name on your server or firewall. It doesn&apos;t yet follow robots.txt rules written for it. Or write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p><pre><code>Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)</code></pre></div></li>
    </ul>
  </main>;
}
