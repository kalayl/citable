import type { Metadata } from "next";
import Link from "next/link";
import AuditWidget from "@/components/AuditWidget";
import GateDemo from "@/components/GateDemo";
import Picture, { type PictureName } from "@/components/Pictures";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = pageMetadata("/", "Can AI search read your website?", "See whether ChatGPT, Claude and Perplexity can reach and read your pages, and get the exact lines to change if they can't. Free, no account.");

const LOOKS: { href: string; picture: PictureName; label: string }[] = [
  { href: "/checks/robots", picture: "gate-mixed", label: "Who gets in" },
  { href: "/checks/extractability", picture: "readable", label: "Text without scripts" },
  { href: "/checks/canonicals", picture: "own-address", label: "Page addresses" },
  { href: "/checks/json-ld", picture: "data", label: "Structured data" },
  { href: "/checks/sitemap", picture: "sitemap", label: "Sitemap links" },
  { href: "/checks/og-cards", picture: "card", label: "Share picture" },
  { href: "/checks/internal-links", picture: "links", label: "Links between pages" },
  { href: "/checks/ai-visibility", picture: "brand", label: "Your name and details" },
  { href: "/checks/content-gaps", picture: "patterns", label: "Descriptions" },
  { href: "/checks/llms-txt", picture: "list", label: "llms.txt, if you have one" },
  { href: "/checks/llms-full-txt", picture: "long-list", label: "llms-full.txt, if you have one" },
  { href: "/onboarding#limits", picture: "answers", label: "Not what AI says about you" },
];

export default function Home() {
  return <main className="landing">
    <section id="top" className="landing-hero page-frame">
      <div className="hero-copy">
        <h1>Can AI search read your website?</h1>
        <p>Find out what&apos;s in the way, and get the lines that fix it.</p>
        <AuditWidget />
      </div>
      <GateDemo />
    </section>
    <section id="checks" className="page-frame landing-section">
      <h2>What we look at</h2>
      <ul className="tiles">{LOOKS.map(l => <li key={l.href}><Link href={l.href}><Picture name={l.picture} /><span>{l.label}</span></Link></li>)}</ul>
    </section>
    <section className="page-frame landing-section">
      <Link href="/connect" className="connect-strip"><Picture name="assistant" /><span><strong>Use it from Claude, ChatGPT or Cursor</strong>Your assistant checks the site and helps you fix it.</span></Link>
    </section>
  </main>;
}
