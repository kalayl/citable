import Link from "next/link";

export default function Pricing() {
  return <section id="pricing" className="pricing-section"><div className="page-frame pricing-grid">
    <div><h2>Free readiness preview</h2><p className="preview-price">$0<span> / audit preview</span></p><p>Public website audit. No signup required. Requests are rate-limited.</p><Link href="#top" className="text-link">Run a readiness audit</Link></div>
    <div className="preview-scope"><h3>Included now</h3><p>Eleven categories of bounded observations, experimental legacy values and manual recommendations for review. No purchase or citation guarantee.</p><h3>Available with configuration</h3><p>Authenticated provider-API panels require a private project and explicitly approved provider budgets. Storage and cron configuration are needed for schedules and history.</p><h3>Not sold in this preview</h3><p>GitHub PR execution, paid subscriptions, alerts, seats, SSO, SLA and white-label features are not available. Consumer ChatGPT and AI Overviews are not monitored.</p></div>
  </div></section>;
}
