import Link from "next/link";

export const metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return <main className="report-message"><h1>There&apos;s no page here</h1><p>The address may have changed, or the link may be wrong.</p><div className="report-actions"><Link href="/" className="button-main">Check a site</Link><Link href="/onboarding" className="button-quiet">How it works</Link></div></main>;
}
