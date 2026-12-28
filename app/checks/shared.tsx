import { CHECK_DOCUMENTATION } from "@/lib/check-documentation";
import type { Metadata } from "next";
import Link from "next/link";
import Picture, { type PictureName } from "@/components/Pictures";

import { SITE_URL } from "@/lib/page-metadata";

export const CHECKS = [
  { slug: "llms-txt", name: "llms.txt" },
  { slug: "llms-full-txt", name: "llms-full.txt" },
  { slug: "json-ld", name: "JSON-LD" },
  { slug: "robots", name: "AI crawler rules" },
  { slug: "extractability", name: "Readable content" },
  { slug: "sitemap", name: "Sitemap" },
  { slug: "canonicals", name: "Canonical tags" },
  { slug: "og-cards", name: "Share cards" },
  { slug: "internal-links", name: "Internal links" },
  { slug: "ai-visibility", name: "Brand details" },
  { slug: "content-gaps", name: "Content patterns" },
] as const;

/** Two pictures show the fault and the fix. One picture means the file or detail is optional. */
const SHOWN: Record<string, { bad?: [PictureName, string]; good: [PictureName, string] }> = {
  "llms-txt": { good: ["list", "A list of links, if you want one"] },
  "llms-full-txt": { good: ["long-list", "Your pages as one text file"] },
  "json-ld": { bad: ["broken-data", "Broken, so it's ignored"], good: ["data", "Valid, so it can be read"] },
  robots: { bad: ["gate-blocked", "AI search is turned away"], good: ["training", "Training blocked, search let in"] },
  extractability: { bad: ["empty", "Empty until scripts run"], good: ["readable", "Text is there from the start"] },
  sitemap: { bad: ["dead-link", "Lists a page that's gone"], good: ["sitemap", "Every address works"] },
  canonicals: { bad: ["copies", "Every page points at the homepage"], good: ["own-address", "Each page gives its own address"] },
  "og-cards": { bad: ["no-image", "The image is missing"], good: ["card", "Picture and title show up"] },
  "internal-links": { bad: ["orphan", "Nothing links to this page"], good: ["links", "Every page can be reached"] },
  "ai-visibility": { good: ["brand", "Your name, address and profiles"] },
  "content-gaps": { good: ["patterns", "A description on each main page"] },
};

export function checkMetadata(
  slug: string,
  title: string,
  description: string
): Metadata {
  const url = `${SITE_URL}/checks/${slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "LLMScore",
      type: "article",
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "LLMScore" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og.png"],
    },
  };
}

export function Annotation({ children }: { children: React.ReactNode }) {
  return <p className="font-hand text-xl text-accent-600">{children}</p>;
}

function CheckPictures({ slug }: { slug: string }) {
  const { bad, good } = SHOWN[slug];
  return <div className="check-pictures">
    {bad && <figure className="shown-bad"><Picture name={bad[0]} /><figcaption>{bad[1]}</figcaption></figure>}
    <figure className={bad ? "shown-good" : undefined}><Picture name={good[0]} /><figcaption>{good[1]}</figcaption></figure>
  </div>;
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-14">
      <h2 className="font-serif text-2xl font-semibold tracking-tight text-gray-900">
        {title}
      </h2>
      <div className="mt-4 space-y-4 leading-relaxed text-gray-600">
        {children}
      </div>
    </section>
  );
}

export function CodePanel({
  label,
  tone = "neutral",
  children,
}: {
  label: string;
  tone?: "good" | "bad" | "neutral";
  children: React.ReactNode;
}) {
  const toneClass =
    tone === "good"
      ? "text-emerald-700"
      : tone === "bad"
        ? "text-red-600"
        : "text-gray-500";
  return (
    <div className="sketch-card overflow-hidden">
      <div
        className={`border-b border-gray-200 bg-gray-50 px-4 py-2 font-mono text-xs ${toneClass}`}
      >
        {label}
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-gray-700">
        {children}
      </pre>
    </div>
  );
}

export function GoodBad({
  good,
  bad,
}: {
  good: React.ReactNode;
  bad: React.ReactNode;
}) {
  return <div className="mt-6 grid gap-6 lg:grid-cols-2">{bad}{good}</div>;
}

export function CheckShell({
  slug,
  annotation,
  h1,
  children,
}: {
  slug: string;
  annotation: string;
  h1: React.ReactNode;
  children: React.ReactNode;
}) {
  const others = CHECKS.filter((c) => c.slug !== slug);
  return (
    <main>

      <article className="mx-auto w-full max-w-3xl px-6 pb-16 pt-10">
        <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-gray-900 sm:text-[2.75rem] sm:leading-[1.1]">
          {h1}
        </h1>

        {children}

        <div className="sketch-card mt-16 p-6 text-center">
          <p className="font-serif text-xl font-semibold text-gray-900">
            Try it on your website
          </p>
          <p className="mt-2 text-sm text-gray-500">
            See whether AI search can read your site. Free, no account.
          </p>
          <Link
            href="/"
            className="button-main mt-5"
          >
            Check my site
          </Link>
        </div>

        <nav className="mt-14 border-t border-gray-200 pt-8" aria-label="Other checks">
          <p className="font-hand text-lg text-gray-400">
            Other checks
          </p>
          <ul className="tiles tiles-small">{others.map(c => <li key={c.slug}><Link href={`/checks/${c.slug}`}><Picture name={SHOWN[c.slug].good[0]} /><span>{c.name}</span></Link></li>)}</ul>
        </nav>
      </article>

    </main>
  );
}

export function CheckDocumentation({slug}:{slug:string}) {
 const doc = CHECK_DOCUMENTATION.find(d => d.slug === slug)!;
 return <CheckShell slug={slug} annotation="Bounded observations" h1={doc.title}>
 <CheckPictures slug={slug} />
 <p className="check-lead">{doc.summary}</p>
 <Section title="What to do"><p>{doc.action}</p><CodePanel label="Example">{doc.example}</CodePanel></Section>
 <details className="technical"><summary>Technical detail</summary><div>
 <Section title="What the current check observes"><p>{doc.observed}</p></Section>
 <Section title="Context and prerequisites"><p>{doc.limits}</p></Section>
 <Section title="How to review the observation"><p>{doc.review}</p></Section>
 <Section title="Illustrative example, not a universal prescription"><p>{doc.interpretation}</p></Section>
 <Section title="Measurement and experimental legacy calculation"><p>Public measurement separates Confirmed issue, Advisory, Unknown, Not applicable and Observed pass. An observed pass applies only to an explicit bounded rule; absence of an emitted failure is not a pass. Missing prerequisites do not earn repair credit.</p><p>{doc.calculation}</p><p>Legacy values are clamped to 0..100 and rounded. They are not readiness certification, risk indicators or predicted citation outcomes. Method changes do not rewrite historical records.</p><Link href="/onboarding" className="underline">Full methodology and fixed weights</Link></Section>
 <Section title="Sources"><p>These explain the rules behind the check. The result is ours, not theirs.</p><ul>{doc.sources.map(s=><li key={s.url}><a href={s.url} className="underline" rel="noreferrer">{s.label}</a></li>)}</ul></Section>
 </div></details>
 </CheckShell>;
}
