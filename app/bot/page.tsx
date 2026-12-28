import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/bot", "LLMScoreBot, our crawler", "What LLMScoreBot reads, when it visits and how to block it.");

export default function BotPage() {
  return <main className="reading">
    <h1>LLMScoreBot, our crawler</h1>
    <p className="lead">If you saw LLMScoreBot in your server logs, someone used LLMScore to check whether AI search can read your site.</p>
    <h2>What it reads</h2>
    <p>It reads robots.txt, llms.txt, your sitemap and up to 10 public pages, and tests whether a few links and images work. It doesn&apos;t run scripts, sign in or fill in forms.</p>
    <h2>When it visits</h2>
    <p>It visits when a person asks for a check, or on a schedule set by a signed-in user. Results are reused for up to an hour.</p>
    <h2>How to recognise and block it</h2>
    <pre><code>Mozilla/5.0 (compatible; LLMScoreBot/1.0; +https://llmscore.io/bot)</code></pre>
    <p>To stop it, block that name on your server or firewall. It reads robots.txt to report on it, but doesn&apos;t yet follow rules written for LLMScoreBot.</p>
  </main>;
}
