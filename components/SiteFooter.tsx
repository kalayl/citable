import Link from "next/link";
import { OPERATOR } from "@/lib/page-metadata";
export default function SiteFooter() {
  return <footer className="site-footer page-frame"><nav aria-label="Footer navigation"><Link href="/onboarding">How it works</Link><Link href="/connect">Use with AI</Link><Link href="/bot">Our crawler</Link><Link href="/support">Support</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><p className="site-operator">LLMScore is run by {OPERATOR.name}, registered in {OPERATOR.place}, number {OPERATOR.number}. {OPERATOR.address}.</p></footer>;
}
