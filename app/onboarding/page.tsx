export const metadata = { title: "Onboarding — LLMScore" };

export default function OnboardingPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6">Getting Started</h1>
      <ol className="list-decimal list-inside space-y-3 text-neutral-700">
        <li><strong>Run a free audit.</strong> Enter your URL on the homepage. No signup needed.</li>
        <li><strong>Review your score.</strong> The 0-100 score shows heuristic AI search readiness across 11 categories.</li>
        <li><strong>Fix issues.</strong> Follow the ranked fix suggestions. GitHub PR fixes are temporarily disabled during early access.</li>
        <li><strong>Create a visibility project</strong> (requires sign-in). Measure how your domain appears in AI model answers for your prompts.</li>
        <li><strong>Track changes.</strong> Schedule recurring audits to monitor your score over time.</li>
      </ol>
      <div className="mt-8 p-4 bg-neutral-100 rounded-lg text-sm text-neutral-600">
        <strong>Note:</strong> Visibility measurement uses OpenAI&apos;s model API, not ChatGPT&apos;s consumer UI or Google AI Overviews.
        Results are a point-in-time snapshot, not a guarantee of real-world AI citation.
      </div>
    </main>
  );
}
