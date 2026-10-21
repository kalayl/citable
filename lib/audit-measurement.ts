import type { AuditResult, CategoryResult, Issue } from './types';
import type { AtomicCheck } from './audit-checks';
export const MEASUREMENT_VERSION = 'bounded-observations-v1';
export const OUTCOMES = ['Confirmed issue', 'Advisory', 'Unknown', 'Not applicable', 'Observed pass'] as const;
export type Outcome = typeof OUTCOMES[number];
export interface MeasurementObservation {
  checkId: string; category: string; outcome: Outcome; applicability: AtomicCheck['applicability'];
  receiptIds: string[]; scope: string[]; reasonCodes: string[];
}
export interface PublicMeasurement {
  version: typeof MEASUREMENT_VERSION;
  observations: MeasurementObservation[];
  coverage: { selectedPages: number; observedPages: number; failedPages: number; boundedChecks: number; unknownChecks: number };
  applicability: { observed: number; unknown: number; notApplicable: number };
  limitations: string[];
}
const optionalRules = new Set(['json-ld-block-absent', 'canonical-absent', 'og-title-absent', 'og-description-absent', 'og-image-absent', 'meta-description-absent']);
export function atomicOutcome(check: AtomicCheck): Outcome {
  if (check.state === 'UNKNOWN' && check.reasonCodes?.includes('optional_convention_absent')) return 'Advisory';
  if (check.state === 'UNKNOWN') return 'Unknown';
  if (check.state === 'NOT_APPLICABLE') return 'Not applicable';
  const rule = check.ruleId || check.checkId.slice(0, check.checkId.indexOf(':'));
  if (optionalRules.has(rule)) return 'Advisory';
  return check.state === 'FAIL' ? 'Confirmed issue' : 'Observed pass';
}
export function issueOutcome(issue: Issue, checks: AtomicCheck[] = []): Outcome {
  if (issue.evidence?.confidence === 'unknown') return 'Unknown';
  if (issue.optional) return 'Advisory';
  const sources = issue.evidence?.sources || [];
  const statusOwner:Record<string,string>={'sitemap-entry-status':'sitemap','llms-txt-entry-status':'llms-txt','og-image-status':'og-cards'};
  const owner=statusOwner[issue.evidence?.rule||''];
  const matching = checks.filter(check => sources.some(source => issue.evidence?.scope === 'bounded-url-status' ? !!owner && check.checkId === `${owner}:url-status:${source.url}` && source.status!=null && check.reasonCodes?.includes(`observed_http_${source.status}`) : check.checkId === `${issue.evidence?.rule}:${source.url}`));
  if (issue.evidence?.scope === 'bounded-url-status' && sources.some(source => !matching.some(check => check.checkId.endsWith(`:url-status:${source.url}`)))) return 'Unknown';
  if (!matching.length) return 'Unknown';
  const outcomes = matching.map(atomicOutcome);
  if (outcomes.every(o => o === 'Not applicable')) return 'Not applicable';
  if (issue.severity === 'pass' && outcomes.every(o => o === 'Observed pass')) return 'Observed pass';
  if (issue.severity !== 'pass' && outcomes.every(o => o === 'Confirmed issue')) return 'Confirmed issue';
  if (outcomes.every(o => o === 'Advisory')) return 'Advisory';
  return 'Unknown';
}
export function buildMeasurement(categories: CategoryResult[], checks: AtomicCheck[], panel?: import('./audit-panel').AuditPanel): PublicMeasurement {
  const observations: MeasurementObservation[] = checks.map(check => ({ checkId: check.checkId, category: categories.find(c => check.checkId.startsWith(c.key + ':') || c.issues.some(i => i.evidence?.rule && check.checkId.startsWith(i.evidence.rule + ':')))?.key || (check.checkId.startsWith('canonical') ? 'canonicals' : check.checkId.startsWith('json-ld') ? 'json-ld' : check.checkId.startsWith('title-') ? 'ai-visibility' : check.checkId.startsWith('og-') ? 'og-cards' : 'unknown'), outcome: atomicOutcome(check), applicability: check.applicability, receiptIds: check.receiptIds, scope: check.scope, reasonCodes: check.reasonCodes || [] }));
  for (const category of categories) for (const issue of category.issues) {
    const outcome = issueOutcome(issue, checks);
    // Supported findings are already counted once in receipt-linked atomic rows.
    if (outcome === 'Confirmed issue' || outcome === 'Observed pass' || outcome === 'Not applicable') continue;
    // Emitted advice is retained without promoting unsupported rules to atomic repair evidence.
    observations.push({checkId:`${category.key}:emitted-observation:${category.issues.indexOf(issue)}`,category:category.key,outcome,applicability:'unknown',receiptIds:[],scope:issue.evidence?.sources.map(s=>s.url)||[],reasonCodes:[outcome==='Advisory'?'purpose_or_optional_convention_review':outcome==='Unknown'?'unsupported_or_unavailable_observation':'supported_bounded_issue_projection']});
  }
  // Semantic adequacy and full-site coverage are never inferred from an empty failure list.
  for (const category of categories) observations.push({checkId: `${category.key}:semantic-adequacy`, category: category.key, outcome: 'Unknown', applicability: 'unknown', receiptIds: [], scope: [], reasonCodes: ['purpose_and_semantic_adequacy_not_measured']});
  return { version: MEASUREMENT_VERSION, observations, coverage: { selectedPages: panel?.selected.length || 0, observedPages: panel?.receipts.filter(r => r.outcome === 'ok').length || 0, failedPages: panel?.receipts.filter(r => r.outcome === 'failed').length || 0, boundedChecks: checks.length, unknownChecks: observations.filter(o => o.outcome === 'Unknown').length }, applicability: { observed: observations.filter(o => o.applicability === 'observed').length, unknown: observations.filter(o => o.applicability === 'unknown').length, notApplicable: observations.filter(o => o.applicability === 'not_applicable').length }, limitations: ['No numeric readiness measurement or unknown-to-pass conversion.', 'Observed pass applies only to the named bounded rule and receipt scope, not category adequacy.', 'Coverage and applicability are reported separately; unknown checks are not removed to inflate a score.', 'Optional conventions are advisory; missing prerequisites do not earn repair credit.', 'Historical results without this contract have unavailable measurement, not inferred passes.'] };
}
export function categorySummary(category: {key?: string}, measurement?: PublicMeasurement): string {
  if (!measurement) return 'Unknown: historical measurement unavailable';
  const rows = measurement.observations.filter(o => o.category === category.key);
  return OUTCOMES.map(outcome => `${rows.filter(o => o.outcome === outcome).length} ${outcome.toLowerCase()}`).join(' · ');
}
export const LEGACY_NOTICE = 'Experimental legacy numeric score, not readiness certification or a risk indicator. Overall = round(sum(category score × fixed weight)); categories = round(clamp(heuristic points, 0, 100)). Unknowns and optional conventions can affect legacy values. No unknown renormalization or calibrated AI citation outcome. See methodology for every category calculation and historical limitations.';
export const LEGACY_WEIGHTS = {'llms-txt':0.12,'json-ld':0.12,robots:0.08,extractability:0.12,sitemap:0.08,canonicals:0.08,'og-cards':0.08,'llms-full':0.04,'internal-links':0.08,'ai-visibility':0.12,'content-gaps':0.08};
