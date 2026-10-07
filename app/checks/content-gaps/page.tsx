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
  "Content gaps: what's missing that stops AI citing you",
  "Thin pages, missing FAQs, absent docs and pricing pages, missing meta descriptions — LLMScore finds the content gaps that keep AI assistants from quoting your site."
);

export default function Page() {
  return (
    <CheckShell
      slug="content-gaps"
      annotation="check no. 11 of 11"
      h1="Content gaps: what should you have that you don't?"
    >
      <Tldr>
        AI systems cite content that answers questions with substance. Pages
        under 500 words rarely make the cut; a site with no FAQ, no docs and no
        pricing page gives them nothing to cite for the exact queries your
        buyers ask. LLMScore maps the gaps — thin pages, missing content
        types, absent meta descriptions — and ranks what to write first.
      </Tldr>

      <Section title="Why do thin pages lose?">
        <p>
          Answer engines extract, then quote. To quote you they need a
          self-contained passage that answers the query — usually 300+ words
          of structured content under a question-shaped heading. A 200-word
          marketing page with no H2s gives them no quotable unit, so the
          citation goes to whoever wrote the real answer — often a
          competitor&apos;s docs page.
        </p>
      </Section>

      <Section title="What does complete vs. gapped content look like?">
        <GoodBad
          bad={
            <CodePanel label="gapped">{`Pages under 500 words:        6 / 8 sampled
FAQ or Q&A content:           none found
Docs / pricing / blog pages:  not detected
Meta descriptions:            2 / 8 pages
H2 structure on long pages:   missing

→ AI crawlers find nothing quotable`}</CodePanel>
          }
          good={
            <CodePanel label="covered">{`Pages under 500 words:        0 / 8 sampled
FAQ section with Q&A:         on key pages
Docs, pricing, blog, about:   all present
Meta descriptions:            8 / 8 pages
H2 question headings:         throughout

→ every buyer query has a citable answer`}</CodePanel>
          }
        />
      </Section>

      <Section title="What LLMScore checks">
        <p>
          Static-text word counts across sampled pages, FAQ / Q&amp;A content
          presence, the standard page types buyers and AI crawlers expect
          (blog, docs, pricing, about, FAQ), meta description coverage, H2
          structure on content pages, and homepage depth. Gaps are ranked by
          how much citation potential they&apos;re costing you.
        </p>
      </Section>
    </CheckShell>
  );
}
