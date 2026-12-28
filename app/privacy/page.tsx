import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/privacy", "Privacy notice (draft)", "What LLMScore stores and why.");
export default function PrivacyPage() {
  return <main className="max-w-2xl mx-auto px-4 py-12"><h1 className="text-3xl font-bold">Privacy notice: operator approval required</h1>
    <p className="mt-4">This is a technical disclosure draft, not an approved legal policy. Legal operator identity, contact address, jurisdiction, retention schedule and subprocessors must be approved before public launch.</p>
    <h2 className="text-xl mt-6">Data used</h2><p>Authentication uses your email and encrypted session cookie. Database projects contain prompts, domain/brand configuration, provider answer evidence and optional feedback. Prompts are sent to OpenAI only on an explicitly activated run; response storage at OpenAI is requested disabled, subject to its own account policy.</p>
    <h2 className="text-xl mt-6">Retention and deletion</h2><p>Readiness cache expires after one hour but database cleanup is operator-managed. Shared reports expire after 30 days and can be revoked. Project deletion cascades runs and learning records. Account deletion, backups retention and data export remain operator-assisted prerequisites, not implemented account-settings features.</p>
    <h2 className="text-xl mt-6">Optional analytics</h2><p>Analytics are off by default and may be opted in or withdrawn using the consent control. Autocapture, session replay and automatic page URLs are disabled. Private prompts, audited domains, emails and repository URLs are excluded from product event payloads.</p>
    <h2 className="text-xl mt-6">No marketing outreach</h2><p>No automated outreach. Email alerts are not available in this preview. No private prompt panels or evidence are automatically published. Sharing requires explicit consent and discloses only readiness category scores.</p>
    <p className="mt-6">Contact: operator identity and support address pending approval. Do not submit confidential content during preview.</p></main>;
}
