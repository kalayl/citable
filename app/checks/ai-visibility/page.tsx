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
  "AI visibility: does your brand show up in AI-generated answers?",
  "AI visibility checks whether AI search engines like ChatGPT, Perplexity, and Google AI Overviews can identify and cite your brand. Learn the signals LLMs use for entity resolution and how to fix gaps."
);

export default function Page() {
  return (
    <CheckShell
      slug="ai-visibility"
      annotation="check no. 10 of 11"
      h1="AI visibility: will AI engines actually mention your brand?"
    >
      <Tldr>
        AI search engines can only cite what they can identify. They resolve
        brands as entities using title tags, Organization JSON-LD, Wikidata
        entries, Crunchbase profiles, and sameAs social links. If those signals
        are missing or inconsistent, your brand is invisible in AI answers
        regardless of how good your content is.
      </Tldr>

      <Section title="How do AI systems identify brands?">
        <p>
          LLMs don&apos;t have a database of companies. They build entity
          understanding from cross-referenced signals: your domain, your
          Organization schema, your social profiles (via sameAs links), and
          third-party knowledge bases like Wikidata and Crunchbase. When
          someone asks an AI &quot;what are the best tools for X?&quot;, the
          models surface brands they can confidently resolve as entities.
        </p>
        <p>
          If your brand name isn&apos;t in your title tags, isn&apos;t in your
          Organization JSON-LD, and isn&apos;t in Wikidata, you&apos;re betting
          that the model memorized you from training data - which gets less
          reliable as the model generalizes.
        </p>
      </Section>

      <Section title="What does invisible vs. visible look like?">
        <GoodBad
          bad={
            "<title>Home</title>\n<meta name=\"description\" content=\"Welcome to our website\">\n<!-- No JSON-LD, no sameAs links, no Wikidata entry -->"
          }
          good={
            "<title>Acme — AI-powered analytics platform</title>\n<meta name=\"description\" content=\"Acme helps teams ship faster with AI analytics.\">\n<script type=\"application/ld+json\">\n{\n  \"@type\": \"Organization\",\n  \"name\": \"Acme\",\n  \"url\": \"https://acme.com\",\n  \"logo\": \"https://acme.com/logo.png\",\n  \"sameAs\": [\n    \"https://twitter.com/acme\",\n    \"https://linkedin.com/company/acme\",\n    \"https://github.com/acme\"\n  ]\n}\n</script>"
          }
        />
      </Section>

      <Section title="What LLMScore checks">
        <ul className="list-disc space-y-2 pl-6 text-gray-700">
          <li>Brand name presence in title tags across sampled pages</li>
          <li>Brand name in meta descriptions</li>
          <li>Organization JSON-LD with a name property matching the domain</li>
          <li>sameAs social profile links (target: 3+)</li>
          <li>Wikidata entity existence for the domain</li>
          <li>Crunchbase profile existence</li>
          <li>Brand mention in llms.txt</li>
          <li>About/Contact page existence in sitemap or homepage links</li>
        </ul>
      </Section>

      <Section title="How to fix low scores">
        <CodePanel label="Minimum viable AI visibility setup">
{`<!-- 1. Title tag with brand name -->
<title>Acme — AI Analytics Platform</title>

<!-- 2. Meta description with brand -->
<meta name="description"
  content="Acme helps teams ship faster with AI-powered analytics.">

<!-- 3. Organization JSON-LD with sameAs -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Acme",
  "url": "https://acme.com",
  "logo": "https://acme.com/logo.png",
  "sameAs": [
    "https://twitter.com/acme",
    "https://linkedin.com/company/acme",
    "https://github.com/acme"
  ]
}
</script>`}
        </CodePanel>
        <p className="mt-4">
          Then create a{" "}
          <a
            href="https://www.wikidata.org/wiki/Special:NewItem"
            className="text-accent-600 underline"
          >
            Wikidata entry
          </a>{" "}
          and a{" "}
          <a
            href="https://www.crunchbase.com/"
            className="text-accent-600 underline"
          >
            Crunchbase profile
          </a>{" "}
          for your company. These are primary sources LLMs use for entity
          resolution.
        </p>
      </Section>
    </CheckShell>
  );
}
