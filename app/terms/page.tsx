import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/terms", "Terms (draft)", "Terms for using LLMScore.");

export default function TermsPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6">Terms of Service</h1>
      <div className="prose prose-neutral space-y-4">
        <p className="text-sm text-neutral-500">
          <strong>Operator identity pending.</strong> These terms require review
          and approval by the operator before public launch.
        </p>
        <h2 className="text-xl font-semibold mt-6">Service</h2>
        <p>LLMScore provides AI search readiness audits. The audit score is a heuristic estimate, not a guarantee of search ranking or AI citation.</p>
        <h2 className="text-xl font-semibold mt-6">No warranty</h2>
        <p>The service is provided "as is" without warranties. Audit results may be incomplete or inaccurate.</p>
        <h2 className="text-xl font-semibold mt-6">Acceptable use</h2>
        <p>Do not abuse the audit API, attempt to access other users&apos; data, or use the service for unauthorized crawling.</p>
        <h2 className="text-xl font-semibold mt-6">Limitations</h2>
        <p>Visibility measurements use named provider APIs, not ChatGPT consumer UI or Google AI Overviews. Results reflect a point-in-time snapshot.</p>
      </div>
    </main>
  );
}
