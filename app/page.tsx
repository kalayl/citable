import Link from "next/link";
import AuditWidget from "@/components/AuditWidget";
import Pricing from "@/components/Pricing";
import ReadinessEvidence from "@/components/ReadinessEvidence";
import { CHECKS } from "./checks/shared";

const descriptions: Record<string, string> = {
  "llms-txt": "File presence, linked URLs and freshness.",
  "llms-full-txt": "An expanded text reference for your site.",
  "json-ld": "Structured data and its alignment with page content.",
  robots: "Access rules for recognised AI crawlers.",
  extractability: "Readable content, headings and answer structure.",
  sitemap: "Page discovery and sitemap completeness.",
  canonicals: "Canonical URLs and duplicate-page signals.",
  "og-cards": "Open Graph and Twitter card metadata.",
  "internal-links": "Navigation and contextual links between pages.",
  "ai-visibility": "Brand and entity signals. A heuristic, not measured mentions.",
  "content-gaps": "Missing answers and thin citation-ready content.",
};

export default function Home() {
  return (
    <main className="landing">
      <section id="top" className="landing-hero page-frame">
        <div className="hero-copy">
          <h1>AI-search<br />readiness</h1>
          <p>Eleven website checks, a weighted score and ranked fixes to review. Start with a public URL.</p>
          <Link href="/onboarding" className="text-link">How the score works</Link>
        </div>
        <div className="audit-stage" data-ui>
          <h2>Audit your website</h2>
          <p className="stage-description">No install or repository access needed.</p>
          <AuditWidget />
          <Link href="/compare" className="text-link compare-link">Compare two websites</Link>
        </div>
        <div className="hero-context">
          <p><strong>Readiness, not a ranking prediction.</strong> The score describes checks on your website. It does not guarantee that an AI system will cite you.</p>
          <p><strong>Keep the evidence.</strong> Open the report to see category scores, issues and manual fix instructions.</p>
        </div>
      </section>

      <ReadinessEvidence />

      <section id="how" className="method-section">
        <div className="page-frame method-grid">
          <h2>From URL<br />to next fix</h2>
          <div>
            <ol className="workflow-list">
              <li><h3>Crawl the public site</h3><p>The audit checks pages, metadata and crawler-facing files. No account is needed for the preview.</p></li>
              <li><h3>Review the weighted score</h3><p>Each category scores out of 100. Fixes are ranked using category weight, severity and the gap in its score.</p></li>
              <li><h3>Make a reviewed change</h3><p>Read the issue and its fix instructions before editing. GitHub connections remain available; PR execution is disabled in this preview.</p></li>
              <li><h3>Check again</h3><p>Compare websites or sign in to manage audit history and recurring readiness schedules.</p></li>
            </ol>
            <div className="method-links"><Link href="/schedules">Audit history</Link><Link href="/sharing">Share a report</Link></div>
          </div>
        </div>
      </section>

      <section id="checks" className="page-frame checks-section">
        <div className="section-heading"><h2>Eleven checks.<br />One report.</h2><p>Inspect the crawl, the content and the signals that help a machine interpret your website. Read what each check measures.</p></div>
        <div className="checks-directory">
          {CHECKS.map((check) => <Link key={check.slug} href={`/checks/${check.slug}`} className="check-row"><h3>{check.name}</h3><p>{descriptions[check.slug]}</p><span aria-hidden="true">↗</span></Link>)}
        </div>
      </section>

      <section className="provider-section page-frame">
        <div><h2>Measure answers<br />separately</h2><p>A readiness check is not a visibility measurement. Private provider panels preserve prompts, raw answers, mentions, citations and repeat denominators.</p><Link href="/visibility" className="text-link">Open provider panels</Link></div>
        <div className="provider-notes"><h3>Know what was measured</h3><p>Provider, model, mode and timestamps stay with the evidence.</p><h3>Choose a finite panel</h3><p>Sign-in, configured storage, provider activation and an approved request budget are required.</p><h3>No consumer monitoring claim</h3><p>These panels do not monitor consumer ChatGPT, Claude UI or Google AI Overviews.</p></div>
      </section>

      <Pricing />

      <section className="page-frame faq-section">
        <h2>Before you audit</h2>
        <div className="faq-list">
          <details><summary>Does a higher score mean more citations?</summary><p>No. The eleven-category score is a heuristic of website readiness, not a forecast of citations or search rankings.</p></details>
          <details><summary>What can I share?</summary><p>With your explicit consent, a share link exposes readiness category scores and the audit timestamp. Private prompts, crawled text, citations and feedback stay private. Links expire after 30 days and can be revoked.</p></details>
          <details><summary>Can I monitor changes?</summary><p>Authenticated readiness schedules and history require database and cron configuration. Cadence depends on the operator’s cron frequency. Email alerts are not enabled.</p></details>
          <details><summary>Will you change my repository?</summary><p>No changes are made by running an audit. GitHub PR execution is currently disabled. Review and apply the manual instructions yourself.</p></details>
        </div>
      </section>
      <footer className="landing-footer page-frame"><p>LLMScore</p><nav aria-label="Footer navigation"><Link href="/onboarding">Methodology</Link><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><small>Website readiness, with evidence.</small></footer>
    </main>
  );
}
