import { CHECK_DOCUMENTATION } from "@/lib/check-documentation";
import { LegacyScoreNote } from "@/components/MeasurementSummary";
import Link from "next/link";
import { AUDIT_METHOD_VERSION } from "@/lib/audit";

export const metadata = { title: "Audit methodology | LLMScore" };

export default function OnboardingPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6">Audit methodology</h1>
      <p className="text-neutral-700 leading-relaxed">Inspect what LLMScore checks, how the score is calculated and how suggested fixes are ordered. Use the evidence and limitations to decide whether a finding warrants a change.</p>
      <div className="space-y-8 mt-8 text-neutral-700 leading-relaxed">
        <section>
          <h2 className="text-2xl font-semibold mb-3">What the audit measures</h2>
          <p>The audit applies eleven heuristic readiness checks to sampled website pages and supporting files. It returns bounded observations and manual recommendations, with experimental legacy numbers retained separately. It does not measure real AI answers, citations, rankings or conversions. Successful sampled pages do not represent a full-site audit.</p>
          <Link href="/#checks" className="text-link">Browse all eleven check categories</Link>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">Evidence-first measurement</h2>
          <p>Confirmed issue requires an explicit supported atomic evaluator and observed input receipts. Advisory reports optional conventions and observations needing purpose review. Unknown means required evidence or evaluator is unavailable. Not applicable means a rule prerequisite is observed absent, not repaired. Observed pass is an explicit successful bounded check, not a category verdict. Empty failure lists never create passes. Coverage and applicability are separate counts with no renormalization, and this measurement has no numeric unknown value.</p>
          <h2 className="text-2xl font-semibold my-3">Experimental legacy calculation</h2><LegacyScoreNote />
          <p>Each category scores out of 100. The overall score is the rounded sum of each category score multiplied by its configured weight. These weights are heuristic choices, not calibrated predictions of citations or business outcomes.</p>
          <div className="evidence-grid mt-4" style={{ display: "block" }}>
            <div className="evidence-weights" data-ui>
              <table><caption className="text-left mb-4 font-medium">Category weights in the current audit configuration</caption><thead><tr><th scope="col">Check group</th><th scope="col">Each</th></tr></thead><tbody><tr><td>llms.txt, JSON-LD, extractability, brand and entity metadata</td><td>12%</td></tr><tr><td>Robots, sitemap, canonicals, social cards, internal links, content gaps</td><td>8%</td></tr><tr><td>llms-full.txt</td><td>4%</td></tr></tbody></table>
              <p className="weight-total">4 × 12% + 6 × 8% + 4% = 100%</p>
            </div>
          </div>
        </section>
        <section><h2 className="text-2xl font-semibold mb-3">Actual category calculations and prerequisites</h2><p>The following formulae describe the current method, not historical equivalence. Historical saved values are not rewritten. Unknown-input return values and optional legacy deductions remain limitations, not evidence of defects.</p>{CHECK_DOCUMENTATION.map(d=><div key={d.slug} className="mt-4"><h3 className="font-semibold">{d.title}</h3><p>{d.calculation}</p><Link href={`/checks/${d.slug}`} className="underline">Observed checks and manual interpretation</Link></div>)}</section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">How suggested fixes are ordered</h2>
          <p>New-method priority fixes include only supported Confirmed issues. They are ordered by legacy issue severity, then the number of affected sampled URLs supported by the issue&apos;s evidence. Ties retain their input order. Optional conventions are excluded from priority fixes. This order does not establish goal fit, implementation effort or usefulness for your business.</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">Public file examples</h2>
          <p>These illustrative excerpts show crawler-rule and page-reference formats. They are not current file snapshots, customer results or evidence that an AI system used the files.</p>
          <div className="evidence-grid mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>
            <div className="evidence-file" data-ui><h3>Crawler access</h3><p>From <Link href="/robots.txt">llmscore.io/robots.txt</Link></p><pre><code>{"User-agent: GPTBot\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /"}</code></pre></div>
            <div className="evidence-file" data-ui><h3>Page references</h3><p>From <Link href="/llms.txt">llmscore.io/llms.txt</Link></p><pre><code>{"# LLMScore\n\n## Pages\n\n- [Home](https://llmscore.io/):\n  What LLMScore audits, how it works,\n  and a sample report. Get your\n  AI search readiness score."}</code></pre></div>
          </div>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">Versions, evidence and uncertainty</h2>
          <p className="mb-3">Current audit method: <code className="break-words">{AUDIT_METHOD_VERSION}</code></p>
          <p>Use the report&apos;s methodology version, source version, audit time and page receipts to interpret the findings. Unknown or failed retrievals must not be treated as evidence that content is absent. A new methodology version is a new measurement, not proof that earlier scores are equivalent.</p>
          <p className="mt-3">Matching the sampled HTML pages alone does not establish equivalent category or overall scores. Auxiliary inputs and coverage can differ between audits. Before/after tracking requires separate activation and evidence checks. Comparisons remain exploratory unless their specific comparability requirements are satisfied; they do not establish causation or business outcomes.</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">Readiness and AI-answer measurement</h2>
          <p>The experimental legacy number is not readiness certification or a risk indicator. Website observations are distinct from AI answers. Private provider panels measure recorded answers separately and require sign-in, configured storage, provider activation and an approved request budget. These API panels do not monitor consumer ChatGPT, Claude UI or Google AI Overviews. Point-in-time answer evidence does not guarantee future citations.</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-3">Preview availability</h2>
          <p>The public readiness preview is free and rate-limited. Running an audit does not change your website or repository. PR execution is disabled. History and schedules require authentication and configured storage and cron; email alerts are not enabled.</p>
        </section>
        <Link href="/#top" className="text-link">Run a free audit</Link>
      </div>
    </main>
  );
}
