import {
  CheckShell,
  Tldr,
  Section,
  CodePanel,
  GoodBad,
  checkMetadata,
} from "../shared";

export const metadata = checkMetadata(
  "content-gaps",
  "Content gaps: missing content that limits AI citations",
  "Content gaps checks for thin pages, missing FAQ sections, absent meta descriptions, and missing key page types (blog, docs, pricing, about) that limit how often AI search engines cite your site."
);

export default function Page() {
  return (
    <CheckShell
      slug="content-gaps"
      annotation="check no. 11 of 11"
      h1="Content gaps: what's missing that AI engines want to cite?"
    >
      <Tldr>
        AI search engines cite pages with substance: 500+ words, clear
        structure, FAQ sections, and complete meta descriptions. If your pages
        are thin, lack headings, or missing key page types like a blog or docs
        section, there&apos;s nothing for AI crawlers to extract and quote.
        LLMScore finds these gaps and ranks them by impact.
      </Tldr>

      <Section title="Why do thin pages hurt AI citations?">
        <p>
          AI crawlers like GPTBot and ClaudeBot read your pages as plain text.
          A page with 200 words gives them almost nothing to work with. They
          need enough content to understand what the page is about, extract a
          relevant snippet, and quote it in an answer. Pages under 500 words
          are rarely cited because they don&apos;t contain enough signal.
        </p>
        <p>
          The same applies to structure. A wall of text with no H2 subheadings
          is hard for an LLM to segment into quotable chunks. Question-based
          headings (&quot;How does X work?&quot;) map directly to AI search
          queries and are preferentially quoted.
        </p>
      </Section>

      <Section title="What does thin vs. substantive content look like?">
        <GoodBad
          bad={
            "<title>Our Platform</title>\n<!-- No meta description -->\n<body>\n  <h1>Platform</h1>\n  <p>Our platform helps you do things. Sign up to learn more.</p>\n</body>\n<!-- ~30 words. Nothing to extract. -->"
          }
          good={
            "<title>Acme Platform — AI Analytics for Engineering Teams</title>\n<meta name=\"description\"\n  content=\"Acme's AI analytics platform helps engineering teams ship faster with real-time insights, automated reporting, and predictive alerts.\">\n<body>\n  <h1>Acme Platform: AI Analytics for Engineering Teams</h1>\n  <h2>What does Acme do?</h2>\n  <p>Acme gives engineering teams real-time visibility into deploy frequency,\n  lead time, and change failure rate...</p>\n  <h2>How does it work?</h2>\n  <p>Acme integrates with your CI/CD pipeline and analyzes...</p>\n  <h2>FAQ</h2>\n  <h3>Does Acme work with GitHub Actions?</h3>\n  <p>Yes. Acme auto-detects GitHub Actions workflows...</p>\n</body>\n<!-- ~500 words, structured, FAQ present. Citable. -->"
          }
        />
      </Section>

      <Section title="What LLMScore checks">
        <ul className="list-disc space-y-2 pl-6 text-gray-700">
          <li>Thin pages (under 500 words of static text)</li>
          <li>Missing FAQ or Q&amp;A format content</li>
          <li>Absent key page types: blog, docs, pricing, about, FAQ</li>
          <li>Pages without meta descriptions</li>
          <li>Content pages (300+ words) with no H2 subheadings</li>
          <li>Homepage content depth (target: 600+ words)</li>
        </ul>
      </Section>

      <Section title="How to fix content gaps">
        <CodePanel label="Quick wins for content depth">
{`<!-- 1. Add a TL;DR to long pages -->
<div class="tldr">
  <h2>TL;DR</h2>
  <p>Acme is an AI analytics platform that helps engineering teams
  ship faster by tracking DORA metrics in real time.</p>
</div>

<!-- 2. Rewrite H2s as questions -->
<h2>How does Acme integrate with my stack?</h2>
<h2>What metrics does Acme track?</h2>
<h2>Is Acme free to try?</h2>

<!-- 3. Add FAQ schema for AI extraction -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [{
    "@type": "Question",
    "name": "Does Acme work with GitHub Actions?",
    "acceptedAnswer": {
      "@type": "Answer",
      "text": "Yes. Acme auto-detects GitHub Actions workflows and tracks deploy frequency, lead time, and change failure rate out of the box."
    }
  }]
}
</script>`}
        </CodePanel>
        <p className="mt-4">
          Focus on depth over breadth. A 800-word blog post with clear
          question-based headings and a TL;DR is more citable than ten 200-word
          posts with generic titles.
        </p>
      </Section>
    </CheckShell>
  );
}
