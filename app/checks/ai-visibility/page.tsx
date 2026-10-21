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
  "Brand and entity metadata: inspect self-declared website signals",
  "Review sampled brand names, Organization structured data and declared identifiers. This readiness category does not measure AI mentions or citations; external identity and applicability remain unverified."
);

export default function Page() {
  return (
    <CheckShell
      slug="ai-visibility"
      annotation="check no. 10 of 11"
      h1="Brand and entity metadata: what does your website declare?"
    >
      <Tldr>
        This category inspects self-declared brand and entity metadata in
        sampled website content. It does not query AI answers or establish
        whether a brand is visible, mentioned or cited. Missing metadata does
        not prove invisibility in AI answers.
      </Tldr>

      <Section title="What can these signals tell you?">
        <p>
          Titles, descriptions, headings and Organization structured data can
          declare a website&apos;s identity. LLMScore uses the observed declarations
          to inspect brand consistency where identity can be inferred. Ownership,
          applicability and external identity remain unverified.
        </p>
        <p>
          A missing brand substring or sameAs identifier is an optional signal,
          not proof of lost citations. Review whether a declaration accurately
          describes your site and helps readers before adding it.
        </p>
      </Section>

      <Section title="What do metadata examples look like?">
        <p>These illustrative examples show different declarations, not measured AI-answer outcomes or a universal Organization schema requirement.</p>
        <GoodBad
          bad={
            "<title>Home</title>\n<meta name=\"description\" content=\"Welcome to our website\">\n<!-- No Organization declaration -->"
          }
          good={
            "<title>Acme - AI-powered analytics platform</title>\n<meta name=\"description\" content=\"Acme helps teams ship faster with AI analytics.\">\n<script type=\"application/ld+json\">\n{\n  \"@type\": \"Organization\",\n  \"name\": \"Acme\",\n  \"url\": \"https://acme.com\",\n  \"logo\": \"https://acme.com/logo.png\",\n  \"sameAs\": [\n    \"https://twitter.com/acme\",\n    \"https://linkedin.com/company/acme\",\n    \"https://github.com/acme\"\n  ]\n}\n</script>"
          }
        />
      </Section>

      <Section title="What LLMScore checks">
        <ul className="list-disc space-y-2 pl-6 text-gray-700">
          <li>Nonempty title tags and observed brand presence across sampled pages</li>
          <li>Observed brand presence in meta descriptions and H1 headings</li>
          <li>Self-declared Organization names and site-associated identity signals</li>
          <li>Declared sameAs identifier URLs; identity and destinations remain unverified</li>
          <li>Wikidata and Crunchbase identity/notability remain unverified; no absence is inferred</li>
          <li>Brand mention in a retrieved llms.txt file when identity can be inferred</li>
          <li>Same-origin About/Contact/help URL patterns in discovered sitemap entries or sampled homepage links; fetched content and page purpose remain unverified</li>
        </ul>
      </Section>

      <Section title="How to review findings">
        <CodePanel label="Illustrative metadata for an applicable organization">
{`<!-- 1. Descriptive title with the actual brand where useful -->
<title>Acme - AI Analytics Platform</title>

<!-- 2. Accurate description for readers -->
<meta name="description"
  content="Acme helps teams ship faster with AI-powered analytics.">

<!-- 3. Organization JSON-LD only for a real applicable entity -->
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
          Use only accurate identifiers belonging to the actual entity.
          Illustrative sites, personal pages and documentation indexes do not
          establish a company or social-profile requirement. Review verified
          external identity evidence and eligibility manually before proposing
          profile changes. Adding metadata does not guarantee future AI mentions
          or citations.
        </p>
      </Section>
    </CheckShell>
  );
}
