import Link from "next/link";
import { Icon } from "@/components/Pictures";
import { CopyButton } from "@/components/Verdict";
import { pageMetadata, SUPPORT_EMAIL } from "@/lib/page-metadata";
export const metadata = pageMetadata("/support", "Support", "Help with LLMScore checks and what they can and can't tell you.");

export default function SupportPage() {
  return (
    <main className="reading">
      <h1>Support</h1>
      <div className="more">
        <details><summary><Icon name="shield" />The check couldn&apos;t read my site</summary><p>Your site may block automated visits, which can turn AI search away too. Ask whoever runs your hosting to allow the crawlers on <Link href="/onboarding">How it works</Link>.</p></details>
        <details><summary><Icon name="again" />I fixed it, but the result is the same</summary><p>Results are kept for up to an hour. Choose “Check again” under your report.</p></details>
        <details><summary><Icon name="reach" />I block that crawler on purpose</summary><p>Choose “It&apos;s on purpose” next to it. Only you see that, and only until you leave the page.</p></details>
        <details><summary><Icon name="mention" />Will AI mention me if the result is clean?</summary><p>Not necessarily. It means AI search can read your site. What it says also depends on what other sites say about you.</p></details>
      </div>
      <div className="address"><a href={`mailto:${SUPPORT_EMAIL}`}><code>{SUPPORT_EMAIL}</code></a><CopyButton text={SUPPORT_EMAIL}>Copy the address</CopyButton></div>
      <p>Tell us the website you checked and what you expected to see.</p>
    </main>
  );
}
