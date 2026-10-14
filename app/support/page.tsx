export const metadata = { title: "Support — LLMScore" };

export default function SupportPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6">Support</h1>
      <div className="space-y-4 text-neutral-700">
        <div>
          <h2 className="text-xl font-semibold mb-2">Getting help</h2>
          <p>For issues, questions, or feedback, please contact the operator (support channel to be published before launch).</p>
        </div>
        <div>
          <h2 className="text-xl font-semibold mb-2">Incident response</h2>
          <ol className="list-decimal list-inside space-y-1">
            <li>Check the health endpoint at <code>/api/health</code></li>
            <li>Review Sentry for errors (if configured)</li>
            <li>Check database connectivity</li>
            <li>Verify environment variables are set</li>
            <li>Contact the operator for production issues</li>
          </ol>
        </div>
        <div>
          <h2 className="text-xl font-semibold mb-2">Known limitations</h2>
          <ul className="list-disc list-inside space-y-1">
            <li>Audit scores are heuristic, not measured visibility</li>
            <li>PR fixes and payments are disabled during early access</li>
            <li>Visibility measurement requires an OpenAI API key and daily budget</li>
            <li>Results may vary between runs due to provider API variability</li>
          </ul>
        </div>
      </div>
    </main>
  );
}
