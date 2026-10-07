import {
  CheckShell,
  Tldr,
  Section,
  CodePanel,
  GoodBad,
  checkMetadata,
} from "../shared";

export const metadata = checkMetadata(
  "ai-visibility",
  "AI visibility: does AI actually know your brand exists?",
  "AI systems only cite brands they can confidently identify. LLMScore checks the entity signals — brand in titles, Organization schema, sameAs links, Wikidata — that make your brand citable by AI assistants."
);

export default function Page() {
  return (
    <CheckShell
      slug="ai-visibility"
      annotation="check no. 10 of 11"
      h1="AI visibility: will AI engines recognize — and cite — your brand?"
    >
      <Tldr>
        Before an AI assistant can recommend you, it has to resolve who you are.
        That resolution runs on entity signals: your brand name in titles and
        schema, an Organization JSON-LD block with sameAs social links, a
        Wikidata entry, an About page. LLMScore checks every signal AI systems
        use to decide whether you&apos;re a real, citable entity — or a
        no-name domain they&apos;ll skip in favour of a competitor.
      </Tldr>

      <Section title="Why does brand entity resolution matter?">
        <p>
          When ChatGPT or Perplexity answers &quot;what&apos;s the best tool
          for X?&quot;, it doesn&apos;t rank pages like Google. It recalls
          <em> entities</em> — companies it can confidently name, describe and
          attribute. That confidence comes from a web of consistent signals:
          your domain, your Organization schema, your social profiles, and
          knowledge bases like Wikidata all pointing at the same brand. Miss
          the signals and you don&apos;t rank lower — you simply don&apos;t
          exist as an entity worth citing.
        </p>
      </Section>

      <Section title="What does a citable entity look like?">
        <GoodBad
          bad={
            <CodePanel label="invisible to AI">{`<title>Home — we build great tools</title>
<!-- no brand name, no Organization schema,
     no sameAs links, no Wikidata entry -->
<!-- AI systems cannot attribute this
     site to any known entity -->`}</CodePanel>
          }
          good={
            <CodePanel label="entity-resolvable">{`<title>Acme — The Widget Platform</title>
<script type="application/ld+json">
{
  "@type": "Organization",
  "name": "Acme",
  "url": "https://acme.io",
  "logo": "https://acme.io/logo.png",
  "sameAs": [
    "https://twitter.com/acme",
    "https://www.linkedin.com/company/acme",
    "https://github.com/acme"
  ]
}
</script>
<!-- plus a Wikidata entity and an /about page
     confirming the same name, logo and story -->`}</CodePanel>
          }
        />
      </Section>

      <Section title="What LLMScore checks">
        <p>
          Brand name presence across page titles and meta descriptions,
          Organization JSON-LD with a matching name, sameAs social profile
          links, a Wikidata entity for your domain, a Crunchbase presence, brand
          mention in llms.txt, and an About or Contact page for verification.
          Each signal is scored and the weakest ones ranked first in your fix
          list.
        </p>
      </Section>
    </CheckShell>
  );
}
