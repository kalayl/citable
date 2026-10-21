import Link from "next/link";
import AuditWidget from "@/components/AuditWidget";
import Pricing from "@/components/Pricing";
import ReadinessEvidence from "@/components/ReadinessEvidence";
import { CHECKS } from "./checks/shared";

const descriptions: Record<string, string> = {
  "llms-txt": "Review the file and its supported page references. File presence does not prove AI adoption.",
  "llms-full-txt": "Inspect the expanded text reference. Its presence does not prove an AI system uses it.",
  "json-ld": "Review observed structured data and page signals. Parser findings do not establish semantic validity.",
  robots: "Inspect crawler-specific access rules. Permission does not prove a crawler visited your site.",
  extractability: "Review readable content and headings in sampled HTML. Browser-rendered completeness remains unverified.",
  sitemap: "Inspect sitemap references and observed URL status. The sample does not establish full-site coverage.",
  canonicals: "Review canonical declarations on sampled pages. Their effect on indexing remains unverified.",
  "og-cards": "Inspect social-card metadata on sampled pages. Metadata presence does not prove a rendered preview.",
  "internal-links": "Review observed links between sampled pages. Site-wide orphan coverage remains unverified.",
  "ai-visibility": "Inspect self-declared brand and entity metadata. This category does not measure AI mentions or citations.",
  "content-gaps": "Review sampled content-length and page-type signals. These heuristics do not prove missing answers across your site.",
};

export default function Home() {
  return (
    <main className="landing">
      <section id="top" className="landing-hero page-frame">
        <div className="hero-copy">
          <h1>Find the website issues to review for AI search</h1>
          <p>Run a free audit of a public URL. Inspect eleven readiness checks and review the suggested fixes before choosing what to change.</p>
          <Link href="/onboarding" className="text-link">Read the audit methodology</Link>
        </div>
        <div className="audit-stage" data-ui>
          <h2>Run your free website audit</h2>
          <p className="stage-description">Enter a public URL. The preview checks your website without installation or repository access.</p>
          <AuditWidget />
          <Link href="/compare" className="text-link compare-link">Compare two websites</Link>
        </div>
        <div className="hero-context">
          <p><strong>The audit describes sampled website observations.</strong> It does not measure AI mentions or citations, predict rankings, or guarantee that an AI system will cite you.</p>
          <p><strong>Review the findings behind the score.</strong> Use the report&apos;s bounded evidence, observed issues and available manual instructions to decide your next change.</p>
        </div>
      </section>

      <ReadinessEvidence />

      <section id="how" className="method-section">
        <div className="page-frame method-grid">
          <h2>Inspect, change and check again</h2>
          <div>
            <ol className="workflow-list">
              <li><h3>Inspect your website&apos;s findings</h3><p>Enter a public URL and review the preview. The audit examines sampled pages, metadata and crawler-facing files.</p></li>
              <li><h3>Review the suggested priorities</h3><p>Read the issues and available fix instructions. Decide which findings matter for your website before editing.</p></li>
              <li><h3>Make a reviewed change</h3><p>Apply the change yourself after reviewing the instructions. Running an audit does not edit your website. </p></li>
              <li><h3>Review a later measurement</h3><p>Run another audit to inspect later findings, or compare two websites. Review coverage and applicability before interpreting a difference.</p></li>
            </ol>
            <div className="method-links"><Link href="/schedules">History and schedule requirements</Link><Link href="/sharing">Report sharing and consent</Link></div>
          </div>
        </div>
      </section>

      <section id="checks" className="page-frame checks-section">
        <div className="section-heading"><h2>Inspect eleven areas of website readiness</h2><p>Open each category to understand its purpose and limits. These checks describe website observations, not measured visibility in AI answers.</p></div>
        <div className="checks-directory">
          {CHECKS.map((check) => <Link key={check.slug} href={`/checks/${check.slug}`} className="check-row"><h3>{check.slug === "ai-visibility" ? "Brand and entity metadata" : check.name}</h3><p>{descriptions[check.slug]}</p><span aria-hidden="true">↗</span></Link>)}
        </div>
      </section>

      <section className="provider-section page-frame">
        <div><h2>Review AI-answer evidence separately</h2><p>Website readiness checks do not measure model answers. When activated, private provider panels let you inspect recorded prompts, answers, mentions and citations with their measurement context.</p><Link href="/visibility" className="text-link">Review provider-panel requirements</Link></div>
        <div className="provider-notes"><h3>Know what was measured</h3><p>Provider, model, mode and timestamps stay with the evidence.</p><h3>Choose a finite panel</h3><p>Private answer panels require separate access and availability.</p><h3>No consumer monitoring claim</h3><p>These panels do not monitor consumer ChatGPT, Claude UI or Google AI Overviews.</p></div>
      </section>

      <Pricing />

      <section className="page-frame faq-section">
        <h2>Before you audit</h2>
        <div className="faq-list">
          <details><summary>Does a higher score mean more citations?</summary><p>No. The number is an experimental legacy heuristic, not readiness certification, a risk indicator or a forecast. Review the evidence-first findings instead.</p></details>
          <details><summary>What can I share?</summary><p>With your explicit consent, a share link exposes the domain, experimental legacy values and calculation disclosure, outcome counts, coverage/applicability counts and audit timestamp. Private prompts, crawled text, citations and feedback stay private. Links expire after 30 days and can be revoked.</p></details>
          <details><summary>Can I monitor changes?</summary><p>Signed-in history and schedules have separate availability requirements. Inspect later findings with their evidence and coverage; a changed legacy score alone does not prove an improvement.</p></details>
          <details><summary>Will you change my repository?</summary><p>No changes are made by running an audit. GitHub PR execution is currently disabled. Review and apply the manual instructions yourself.</p></details>
        </div>
      </section>
      <footer className="landing-footer page-frame"><p>LLMScore</p><nav aria-label="Footer navigation"><Link href="/onboarding">Methodology</Link><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><small>Website readiness, with evidence.</small></footer>
    </main>
  );
}
