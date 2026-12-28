import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {trackingReady,TRACKING_VERSION,ownedEvent,ownedSnapshot,OWNED_HOSTS} from './tracking-store';
import {ApiError} from './tenant';
import {textHash} from './audit-inputs';
import {fixGates,ownedGateSummary,pilotOutcomePanels,type Evidence} from './tracking-gates';
import {pairChecks,acquisitionBounds} from './audit-checks';
import {AUDIT_METHOD_VERSION} from './audit';
const digest=z.string().regex(/^[a-f0-9]{64}$/),ref=z.string().regex(/^operator:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/),uuid=z.string().uuid(),count=z.number().int().nonnegative().max(10000);
// Only implemented bounded claims, never arbitrary signed rubrics or freeform targets.
const claim=z.object({rule:z.enum(['json-ld-invalid-json','json-ld-block-absent','canonical-absent','canonical-href-missing','canonical-href-unparseable','title-absent','og-title-absent','og-description-absent','og-image-absent']),url:z.string().url().max(2048),checkVersion:z.literal('atomic-bounded-v3')}).strict();
const controlledFix=z.object({methodVersion:z.literal(AUDIT_METHOD_VERSION),sourceVersion:z.string().min(1).max(200),inputVersion:z.literal('native-inputs-v1'),comparatorVersion:z.literal('atomic-pairs-v1'),targets:z.array(claim).min(1).max(30),controls:z.array(claim).min(1).max(30),controlPolicy:z.literal('exact_all_baseline_passing')}).strict();
const plan=z.object({kind:z.literal('validation_plan'),planVersion:z.string().min(1).max(100),purpose:z.enum(['controlled_fix','quality','pilot','ai']),sites:z.array(z.enum(['regeno.farm','llmscore.io'])).min(1).max(2),frozenAt:z.string().datetime(),rubricVersion:z.literal('atomic-bounded-v3'),controlledFix:controlledFix.optional(),plannedUnits:count,minGain:z.number().finite().nonnegative().optional(),queries:z.array(z.string().min(1).max(200)).max(30).optional(),note:z.string().max(2000)}).strict().superRefine((p,ctx)=>{if((p.purpose==='controlled_fix')!==!!p.controlledFix)ctx.addIssue({code:'custom',message:'controlled_fix requires typed frozen claims only'});});
type Plan=z.infer<typeof plan>;
const claimId=(c:z.infer<typeof claim>)=>c.rule+':'+c.url;
const sameSet=(a:string[],b:string[])=>Array.isArray(a)&&Array.isArray(b)&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.length===b.length&&a.every(x=>b.includes(x));
function bindPlan(p:Plan,domain:string){
 if(!sameSet(p.sites,[domain]))throw new ApiError(400,'plan_site_binding_invalid');
 const f=p.controlledFix;if(!f)return;
 if(!process.env.VERCEL_GIT_COMMIT_SHA||f.sourceVersion!==process.env.VERCEL_GIT_COMMIT_SHA)throw new ApiError(400,'plan_source_version_unsupported');
 const ids=[...f.targets,...f.controls].map(claimId);
 if(p.plannedUnits!==f.targets.length||new Set(ids).size!==ids.length||[...f.targets,...f.controls].some(c=>{const u=new URL(c.url);return u.protocol!=='https:'||u.hostname!==domain||u.host!==domain||!!u.username||!!u.password||!!u.hash||u.href!==c.url;}))throw new ApiError(400,'plan_claim_roster_invalid');
}
const receipt=z.object({kind:z.literal('evidence_receipt'),planId:ref,planSha256:digest,type:z.enum(['source','label','consent','implementation','price','payment','provider_observation','analysis']),documentSha256:digest,observedAt:z.string().datetime(),snapshotId:uuid.optional(),comparisonId:uuid.optional(),outcome:z.enum(['supported','refuted','unknown']),ownerSubject:z.string().min(1).max(100).optional(),currency:z.string().regex(/^[A-Z]{3}$/).optional(),amountMinor:count.optional(),termsSha256:digest.optional(),priceReceiptId:ref.optional(),provider:z.string().max(100).optional(),model:z.string().max(100).optional(),locale:z.string().max(30).optional(),query:z.string().max(200).optional(),phase:z.enum(['baseline','followup','control']).optional(),note:z.string().max(2000)}).strict();
const dossier={planId:ref,planSha256:digest,receiptIds:z.array(ref).max(100),comparisonIds:z.array(uuid).max(100),note:z.string().max(2000)};
export const EvaluationSchema=z.discriminatedUnion('kind',[plan,receipt,...(['quality_evaluation','fix_evaluation','pilot_evaluation','ai_trial_analysis'] as const).map(kind=>z.object({kind:z.literal(kind),...dossier}).strict())]);
export function evaluationPayload(owner:string,domain:string,data:unknown,expiresAt:string,nonce:string){return JSON.stringify({owner,domain,dataSha256:textHash(JSON.stringify(data)),expiresAt,nonce});}
type Row={id:string;kind:string;data:Record<string,any>;created_at?:string};
export async function evaluateDossier(owner:string,domain:string,input:z.infer<typeof EvaluationSchema>){
 if(input.kind==='validation_plan')return null;
 const p=await ownedEvent(owner,domain,input.planId) as unknown as Row,planData=plan.parse(p.data.evaluation);
 if(p.kind!=='validation_plan'||!planData||p.data.evaluationSha256!==input.planSha256||Date.parse(planData.frozenAt)>Date.parse(p.created_at||''))throw new ApiError(400,'frozen_plan_linkage_invalid');
 if(textHash(JSON.stringify(planData))!==input.planSha256)throw new ApiError(400,'frozen_plan_digest_invalid');
 bindPlan(planData,domain);
 if(input.kind==='evidence_receipt'){
  if(Date.parse(input.observedAt)<Date.parse(planData.frozenAt)||Date.parse(input.observedAt)>Date.now())throw new ApiError(400,'receipt_chronology_invalid');
  if(input.snapshotId){const s=await ownedSnapshot(owner,domain,input.snapshotId);if(input.documentSha256!==textHash(JSON.stringify(s.result)))throw new ApiError(400,'source_digest_mismatch');}
  if(input.comparisonId){const c=await ownedEvent(owner,domain,input.comparisonId);if(c.kind!=='comparison'||input.documentSha256!==textHash(JSON.stringify(c.data)))throw new ApiError(400,'comparison_digest_mismatch');}
  if(input.type==='payment'){if(!input.priceReceiptId||!input.currency||input.amountMinor===undefined||!input.termsSha256)throw new ApiError(400,'payment_price_terms_missing');const price=await ownedEvent(owner,domain,input.priceReceiptId) as unknown as Row;const e=price.data.evaluation;if(price.kind!=='evidence_receipt'||e?.type!=='price'||e.planId!==input.planId||e.currency!==input.currency||e.amountMinor!==input.amountMinor||e.termsSha256!==input.termsSha256||e.ownerSubject!==input.ownerSubject||Date.parse(e.observedAt)>=Date.parse(input.observedAt))throw new ApiError(400,'payment_price_link_mismatch');}
  if(input.type==='provider_observation'&&(!input.provider||!input.model||!input.locale||!input.query||!input.phase||!planData.queries?.includes(input.query)))throw new ApiError(400,'provider_receipt_metadata_missing');
  return null;
 }
 if(new Set(input.receiptIds).size!==input.receiptIds.length||new Set(input.comparisonIds).size!==input.comparisonIds.length)throw new ApiError(400,'duplicate_dossier_refs');
 const receipts=await Promise.all(input.receiptIds.map(async id=>{const r=await ownedEvent(owner,domain,id) as unknown as Row;if(r.kind!=='evidence_receipt'||r.data.evaluation?.planId!==input.planId||r.data.evaluation?.planSha256!==input.planSha256)throw new ApiError(400,'receipt_plan_mismatch');return r;}));
 if(input.kind==='pilot_evaluation'){
  if(planData.purpose!=='pilot')throw new ApiError(400,'plan_purpose_mismatch');
  // Receipt counts are not independently confirmed cohort outcomes. Unknown
  // unstructured labels cannot prove accuracy AND actionability, or settlement.
  return {state:'NOT_ELIGIBLE',...pilotOutcomePanels({evidenceIds:receipts.map(r=>r.data.evaluation.documentSha256),accurateActionable:null,implemented:null,paid:null,observedOwners:new Set(receipts.map(r=>r.data.evaluation.ownerSubject).filter(Boolean)).size}),plannedUnits:planData.plannedUnits,observedReceipts:receipts.length,reasonCodes:['only_two_owned_sites_authorized','independent_outcome_evidence_not_measured']};
 }
 if(input.kind!=='fix_evaluation'){return {state:'NOT_ELIGIBLE',reasonCodes:['only_two_owned_sites_authorized','no_clean_holdout_or_ten_owner_cohort','no_independently_justified_ai_estimator'],plannedUnits:planData.plannedUnits,observedReceipts:receipts.length,actualOwnedSites:2};}
 if(planData.purpose!=='controlled_fix')throw new ApiError(400,'plan_purpose_mismatch');
 const frozen=planData.controlledFix!;
 const targetIds=frozen.targets.map(claimId),controlIds=frozen.controls.map(claimId);
 let repaired=0,targeted=0,newFailures=0,previouslyPassing=0,unknown=0;
 // Exactly one complete prespecified roster, not repeated post-selected pairs.
 if(input.comparisonIds.length!==1)unknown++;
 for(const id of input.comparisonIds){
  const c=await ownedEvent(owner,domain,id) as unknown as Row;if(c.kind!=='comparison')throw new ApiError(400,'pair_required');
  const raw=c as unknown as {baseline_snapshot_id:string;post_snapshot_id:string;intervention_id:string};
  const b=await ownedSnapshot(owner,domain,raw.baseline_snapshot_id),a=await ownedSnapshot(owner,domain,raw.post_snapshot_id),i=await ownedEvent(owner,domain,raw.intervention_id);
  const intervention=i.data as {checkIds:string[];targetUrls:string[];implementedAt:string};
  if(i.kind!=='intervention'||!sameSet(intervention.checkIds,targetIds)||!sameSet(intervention.targetUrls,[...new Set(frozen.targets.map(t=>t.url))]))throw new ApiError(400,'frozen_target_roster_mismatch');
  for(const r of [b.result,a.result]){
   if(r.domain!==domain||new URL(r.url).hostname!==domain||r.methodology?.version!==frozen.methodVersion||r.methodology?.sourceVersion!==frozen.sourceVersion||r.trackingEvidence?.version!==frozen.inputVersion||c.data.comparatorVersion!==frozen.comparatorVersion)throw new ApiError(400,'actual_measurement_binding_mismatch');
   for(const t of [...frozen.targets,...frozen.controls]){const checks=r.trackingEvidence.checks.filter(x=>x.checkId===claimId(t));if(checks.length!==1||checks[0].version!==t.checkVersion)throw new ApiError(400,'frozen_check_binding_mismatch');}
  }
  if(!sameSet(b.result.trackingEvidence!.checks.filter(x=>x.state==='PASS').map(x=>x.checkId),controlIds))throw new ApiError(400,'frozen_control_roster_mismatch');
  const rows=pairChecks(b.result,a.result,targetIds);
  for(const t of targetIds){const r=rows.find(r=>r.checkId===t)!;targeted++;if(!r.comparable||r.before!=='FAIL')unknown++;else if(r.after==='PASS')repaired++;}
  for(const t of controlIds){const r=rows.find(r=>r.checkId===t)!;previouslyPassing++;if(!r.comparable||r.before!=='PASS')unknown++;else if(r.after==='FAIL')newFailures++;}
  const bounds=acquisitionBounds(b.result),created=Date.parse(p.created_at||''),implemented=Date.parse(intervention.implementedAt);
  if(!bounds||!Number.isFinite(created)||!Number.isFinite(implemented)||Date.parse(planData.frozenAt)>=bounds.start||created>=bounds.start||created>=implemented)unknown++;
 }
 const e:Evidence={planVersion:planData.planVersion,frozen:true,verified:targeted===planData.plannedUnits&&input.comparisonIds.length>0,evidenceIds:input.comparisonIds.map(id=>textHash(id)),unknown,exclusions:0};
 return {...fixGates({e,repaired,targeted,newFailures,previouslyPassing}),plannedUnits:planData.plannedUnits,claimScope:'per-check controlled mechanism only; aggregate score and cohort unmeasured'};
}
/** Only signed operator records, linked and recomputed. Signature is not numerical evidence. */
export async function appendOperatorEvaluation(owner:string,domain:string,data:unknown,authority:{expiresAt:string;nonce:string;signature:string}){
 const key=process.env.NATIVE_TRACKING_EVALUATOR_SIGNING_SECRET;if(!key||key.length<32)throw new ApiError(503,'operator_evaluation_authority_unconfigured');
 const expiry=Date.parse(authority.expiresAt);if(!Number.isFinite(expiry)||expiry<=Date.now()||expiry>Date.now()+300000||!/^operator:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(authority.nonce))throw new ApiError(403,'invalid_operator_authority');
 const expected=createHmac('sha256',key).update(evaluationPayload(owner,domain,data,authority.expiresAt,authority.nonce)).digest(),supplied=Buffer.from(authority.signature,'hex');if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))throw new ApiError(403,'invalid_operator_signature');
 const input=EvaluationSchema.parse(data);if(input.kind==='validation_plan'&&(Date.parse(input.frozenAt)>Date.now()||Date.parse(input.frozenAt)<Date.now()-300000||new Set(input.sites).size!==input.sites.length||input.sites.some(s=>!OWNED_HOSTS.includes(s))))throw new ApiError(400,'plan_scope_or_freeze_invalid');
 if(input.kind==='validation_plan')bindPlan(input,domain);
 const db=await trackingReady(),prior=await db.execute(sql`SELECT data FROM audit_validation_records WHERE id=${authority.nonce} AND owner=${owner} AND domain=${domain}`);if(prior.rows.length)throw new ApiError(409,(prior.rows[0].data as any).evaluationSha256===textHash(JSON.stringify(input))?'operator_receipt_already_accepted':'operator_nonce_conflict');
 const gates=await evaluateDossier(owner,domain,input),payload={schemaVersion:TRACKING_VERSION,evaluation:input,evaluationSha256:textHash(JSON.stringify(input)),gates,operatorAuthority:{expiresAt:authority.expiresAt,nonce:authority.nonce,payloadSha256:textHash(JSON.stringify(data))},claimScope:'owned local dossier; no activation of external workflows'};
 await db.execute(sql`INSERT INTO audit_validation_records(id,owner,domain,kind,data) VALUES(${authority.nonce},${owner},${domain},${input.kind},${JSON.stringify(payload)}::jsonb)`);return {recordId:authority.nonce,planSha256:input.kind==='validation_plan'?textHash(JSON.stringify(input)):undefined,gates};
}
export async function storedGateSummary(owner:string,domain:string){const db=await trackingReady(),r=await db.execute(sql`SELECT * FROM audit_validation_records WHERE owner=${owner} AND domain=${domain} AND kind IN ('fix_evaluation','quality_evaluation','pilot_evaluation','ai_trial_analysis') ORDER BY created_at DESC,id DESC LIMIT 100`);const summary=ownedGateSummary();const evaluations=[];for(const row of r.rows){try{const input=EvaluationSchema.parse((row.data as any).evaluation);evaluations.push({recordId:row.id,gates:await evaluateDossier(owner,domain,input)});}catch{evaluations.push({recordId:row.id,gates:{state:'BLOCKED',reasonCodes:['legacy_or_invalid_dossier']}});}}return {...summary,evaluations};}
