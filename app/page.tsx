import type { Metadata } from "next";
import Link from "next/link";
import AuditWidget from "@/components/AuditWidget";
import { StatusMark } from "@/components/Verdict";
import { pageMetadata } from "@/lib/page-metadata";
import { CHECKS } from "./checks/shared";

export const metadata: Metadata = pageMetadata("/", "Can AI search read your website?", "See whether ChatGPT, Claude and Perplexity can reach and read your pages, and get the exact lines to change if they can't. Free, no account.");

export default function Home() {
  return <main className="landing">
    <section id="top" className="landing-hero page-frame">
      <div className="hero-copy">
        <h1>Can AI search read your website?</h1>
        <p>See whether ChatGPT, Claude and Perplexity can reach your pages, and get the exact lines to change if they can&apos;t.</p>
        <AuditWidget />
      </div>
      <figure className="example">
        <figcaption>Example result</figcaption>
        <p className="example-headline">ChatGPT search and Perplexity are blocked from this site</p>
        <ul>
          <li><span>Can AI search reach it?</span><StatusMark status="blocked" label="Blocked" /></li>
          <li><span>Can it read the pages?</span><StatusMark status="good" label="Good" /></li>
          <li><span>Are the pages clear?</span><StatusMark status="fix" label="2 to fix" /></li>
        </ul>
        <pre aria-label="Example lines to add to robots.txt"><code>{"User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /"}</code></pre>
      </figure>
    </section>

    <section id="how" className="page-frame landing-section">
      <h2>One block can hide a good site</h2>
      <div className="landing-columns">
        <div><h3>Reach</h3><p>Search crawlers and training crawlers have different names. Blocking the wrong one can take you out of ChatGPT&apos;s search answers without you noticing.</p></div>
        <div><h3>Read</h3><p>Many AI crawlers don&apos;t run scripts. If your text only appears after the page loads, they may see an empty page.</p></div>
        <div><h3>Understand</h3><p>Repeated titles, wrong page addresses and dead sitemap links make it harder to tell which page answers a question.</p></div>
      </div>
      <p className="landing-limit">We check your website, not AI answers. A clean result means AI search can read your site. It doesn&apos;t mean AI will mention you. <Link href="/onboarding">How it works</Link></p>
    </section>

    <section id="checks" className="page-frame landing-section">
      <h2>Read more about each check</h2>
      <ul className="check-links">{CHECKS.map(check => <li key={check.slug}><Link href={`/checks/${check.slug}`}>{check.name}</Link></li>)}</ul>
    </section>
  </main>;
}
