import Link from 'next/link';
import { categorySummary, LEGACY_NOTICE, type PublicMeasurement } from '@/lib/audit-measurement';
export function LegacyScoreNote() { return <p className="mt-3 text-xs text-gray-600">{LEGACY_NOTICE} <Link href="/onboarding" className="underline">Calculation and limitations</Link></p>; }
export default function MeasurementSummary({category,measurement}:{category?:{key?:string};measurement?:PublicMeasurement}) {
 if(category) return <p className="mt-2 text-sm text-gray-600">{categorySummary(category,measurement)}</p>;
 if(!measurement)return <p className="mt-2 text-sm">Unknown: historical bounded measurement unavailable. No passes inferred.</p>;
 return <div className="mt-3 text-sm"><p>Evidence-first observations: confirmed issues, advisories, unknowns, not applicable and bounded observed passes.</p><p>Page coverage: {measurement.coverage.observedPages} observed / {measurement.coverage.selectedPages} selected; {measurement.coverage.failedPages} failed. Applicability: {measurement.applicability.observed} observed, {measurement.applicability.unknown} unknown, {measurement.applicability.notApplicable} not applicable. Unknowns are not converted into passes.</p></div>;
}
