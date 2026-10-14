export const metadata = { title: "Privacy — LLMScore" };

export default function PrivacyPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6">Privacy Policy</h1>
      <div className="prose prose-neutral space-y-4">
        <p className="text-sm text-neutral-500">
          <strong>Operator identity pending.</strong> This privacy policy requires
          review and approval by the operator before public launch. The current
          text is a placeholder.
        </p>
        <h2 className="text-xl font-semibold mt-6">What we collect</h2>
        <p>Your email (if you sign in), audit URLs you submit, and audit results. We do not sell or transfer your data.</p>
        <h2 className="text-xl font-semibold mt-6">Cookies</h2>
        <p>We use a first-party session cookie for anonymous audit credits and authentication. No third-party tracking cookies.</p>
        <h2 className="text-xl font-semibold mt-6">Analytics</h2>
        <p>Anonymous usage analytics via PostHog, with PII redaction. Analytics are consent-based and can be disabled.</p>
        <h2 className="text-xl font-semibold mt-6">Data retention</h2>
        <p>Audit results are cached for 1 hour. Account data is retained until you delete your account. Visibility run data is retained until project deletion.</p>
        <h2 className="text-xl font-semibold mt-6">Your rights</h2>
        <p>You can delete your data at any time via the account settings. Contact the operator for data export.</p>
        <h2 className="text-xl font-semibold mt-6">Contact</h2>
        <p>For privacy questions, contact the operator (identity to be published before launch).</p>
      </div>
    </main>
  );
}
