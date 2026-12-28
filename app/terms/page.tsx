import Link from "next/link";
import { Icon } from "@/components/Pictures";
import { OPERATOR, pageMetadata, SUPPORT_EMAIL } from "@/lib/page-metadata";

export const metadata = pageMetadata("/terms", "Terms", "The terms for using LLMScore's free preview, on the website or through an AI assistant.");

export default function TermsPage() {
  return <main className="reading">
    <h1>Terms</h1>
    <p className="lead">LLMScore is a free preview run by {OPERATOR.name}. By using it, on this website or through an AI assistant, you agree to these terms with us.</p>
    <ul className="facts">
      <li><Icon name="read" size={28} /><div><h2>What a result means</h2><p>We read up to 10 public pages and say what may stop AI search reading them. A result can be incomplete or wrong. It doesn&apos;t promise that AI will find, mention or recommend a website.</p></div></li>
      <li><Icon name="tick" size={28} /><div><h2>Check changes before you make them</h2><p>You decide what to change on your website. Test the lines we suggest first, and keep a copy of what was there.</p></div></li>
      <li><Icon name="reach" size={28} /><div><h2>Use it fairly</h2><p>Check public websites only. Don&apos;t overload our service or anyone else&apos;s, get around its limits, or try to reach other people&apos;s data.</p></div></li>
      <li><Icon name="again" size={28} /><div><h2>It may change</h2><p>This is a preview, so features can change, pause or stop. We&apos;ll say so here before we charge for anything.</p></div></li>
      <li><Icon name="shield" size={28} /><div><h2>No guarantees</h2><p>We provide LLMScore as it is, without warranties, as far as the law allows. Nothing here limits rights or responsibilities that can&apos;t be limited by law.</p></div></li>
    </ul>
    <p>See also <Link href="/privacy">Privacy</Link>. Questions? Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    <p className="updated">Last updated 28 December 2026.</p>
  </main>;
}
