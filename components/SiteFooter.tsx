import Link from "next/link";
export default function SiteFooter() {
  return <footer className="site-footer page-frame"><nav aria-label="Footer navigation"><Link href="/onboarding">How it works</Link><Link href="/connect">Use with AI</Link><Link href="/bot">Our crawler</Link><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav></footer>;
}
