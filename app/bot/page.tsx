import { Icon } from "@/components/Pictures";
import { pageMetadata, SUPPORT_EMAIL } from "@/lib/page-metadata";

export const metadata = pageMetadata("/bot", "LLMScoreBot, our crawler", "What LLMScoreBot reads, when it visits and how to block it.");

export default function BotPage() {
  return <main className="reading">
    <h1>LLMScoreBot, our crawler</h1>
    <p className="lead">If you saw LLMScoreBot in your server logs, someone used LLMScore to check whether AI search can read your site.</p>
    <ul className="facts">
      <li><Icon name="read" size={28} /><div><h2>What it reads</h2><p>robots.txt, llms.txt, your sitemap and up to 10 public pages. It also tests a few links and images. It never signs in, runs scripts or fills in forms.</p><p>It asks for the homepage a few more times with an AI crawler&apos;s name added, to see whether the server refuses that name. It always says it&apos;s LLMScoreBot, and it skips names your robots.txt keeps out.</p></div></li>
      <li><Icon name="time" size={28} /><div><h2>When it visits</h2><p>When someone asks for a check, or on a signed-in user&apos;s schedule. Results are reused for up to an hour.</p></div></li>
      <li><Icon name="shield" size={28} /><div><h2>How to block it</h2><p>Add these lines to robots.txt. We follow rules written for our name. A rule for every crawler doesn&apos;t stop us, because reporting on it is what we do. Questions? Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p><pre><code>{"User-agent: LLMScoreBot\nDisallow: /"}</code></pre><p>Its full names:</p><pre><code>{"Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)\nMozilla/5.0 (compatible; LLMScoreBot/1.0; access test for OAI-SearchBot; +https://llmscore.io/bot)"}</code></pre></div></li>
    </ul>
  </main>;
}
