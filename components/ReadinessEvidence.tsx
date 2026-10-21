import Link from "next/link";

export default function ReadinessEvidence() {
  return <section className="page-frame evidence-section">
    <div className="section-heading"><h2>Choose your next change from the findings</h2><p>See which checks found an issue and which observations need interpretation. Review the evidence before applying a suggested fix.</p></div>
    <div className="evidence-grid">
      <div className="evidence-file" data-ui><h3>Inspect access and discovery</h3><p>Review crawler rules, sitemap entries and page references. Check the observed access or discovery issue before changing a file.</p></div>
      <div className="evidence-file" data-ui><h3>Review content and metadata</h3><p>Inspect readable page content, structured data and brand signals. Separate observed issues from optional conventions and unverified findings.</p></div>
      <div className="evidence-file" data-ui><h3>Decide what to fix first</h3><p>Start with the suggested fixes, then assess their relevance to your website. The priority order does not establish business impact or effort.</p></div>
    </div>
    <Link href="/onboarding" className="text-link">Inspect the checks, weights and limitations</Link>
  </section>;
}
