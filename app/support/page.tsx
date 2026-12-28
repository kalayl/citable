import Link from "next/link";
import { pageMetadata } from "@/lib/page-metadata";
export const metadata = pageMetadata("/support", "Support", "Help with LLMScore checks and what they can and can't tell you.");

export default function SupportPage() {
  return (
    <main className="reading">
      <h1>Support</h1>
      <p className="lead">LLMScore is a free preview, and it doesn&apos;t have a support address yet. These answers cover the usual questions.</p>
      <h2>The check couldn&apos;t read my site</h2>
      <p>Some sites block automated visits. If yours does, AI search crawlers may be turned away too. Ask whoever runs your hosting or firewall to allow the crawlers listed on <Link href="/onboarding">How it works</Link>.</p>
      <h2>I fixed something but the result is the same</h2>
      <p>Results are kept for up to an hour. Choose “Check again” under your report to read the site afresh.</p>
      <h2>The result says a block I put there on purpose is a problem</h2>
      <p>Choose “It&apos;s on purpose, hide this” next to it. Only you see that change, and it lasts until you leave the page.</p>
      <h2>Does a clean result mean AI will mention me?</h2>
      <p>No. It means AI search can read your site. What it says depends on much more, including what other sites say about you.</p>
    </main>
  );
}
