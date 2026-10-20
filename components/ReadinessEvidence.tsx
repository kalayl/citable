import Link from "next/link";

// These are excerpts of LLMScore's own public files and scoring configuration,
// not an invented audit, customer result or claim about model behaviour.
export default function ReadinessEvidence() {
  return <section className="page-frame evidence-section">
    <div className="section-heading"><h2>What the audit reads</h2><p>Actual excerpts from LLMScore’s public files, alongside the weights used by the audit. No sample score presented as a result.</p></div>
    <div className="evidence-grid">
      <div className="evidence-file" data-ui><h3>Crawler access</h3><p>From <Link href="/robots.txt">llmscore.io/robots.txt</Link></p><pre><code>{"User-agent: GPTBot\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /"}</code></pre></div>
      <div className="evidence-file" data-ui><h3>Page references</h3><p>From <Link href="/llms.txt">llmscore.io/llms.txt</Link></p><pre><code>{"# LLMScore\n\n## Pages\n\n- [Home](https://llmscore.io/):\n  What LLMScore audits, how it works,\n  and a sample report. Get your\n  AI search readiness score."}</code></pre></div>
      <div className="evidence-weights" data-ui><h3>Score weighting</h3><p>From the audit configuration</p><table><thead><tr><th scope="col">Check group</th><th scope="col">Each</th></tr></thead><tbody><tr><td>llms.txt, JSON-LD, extractability, brand signals</td><td>12%</td></tr><tr><td>Robots, sitemap, canonicals, social cards, internal links, content gaps</td><td>8%</td></tr><tr><td>llms-full.txt</td><td>4%</td></tr></tbody></table><p className="weight-total">4 × 12% + 6 × 8% + 4% = 100%</p></div>
    </div>
  </section>;
}
