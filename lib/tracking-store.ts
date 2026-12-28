import {sql} from 'drizzle-orm';
import {durable} from './monitoring-store';
import {ApiError} from './tenant';
import {safeUrl} from './safety';
import {textHash} from './audit-inputs';
import {pairChecks,acquisitionBounds} from './audit-checks';
import type {AuditResult} from './types';
import {z} from 'zod';
import {NATIVE_TRACKING_DDL_SHA256} from './tracking-version';
export const TRACKING_VERSION='native-tracking-v1';
export const OWNED_HOSTS=['regeno.farm','llmscore.io']; // No aliases have separately verified authority.
export function ownedDomain(value:string){const host=safeUrl(value).hostname;if(!OWNED_HOSTS.includes(host))throw new ApiError(403,'owned_tracking_scope_only');return host;}
const id=z.string().uuid();
export const CaptureSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('baseline'),consent:z.literal(true),requestKey:id}).strict(),
 z.object({action:z.literal('retest'),consent:z.literal(true),requestKey:id,baselineId:id,interventionId:id}).strict()
]);
export const InterventionSchema=z.object({action:z.literal('intervention'),baselineId:id,checkIds:z.array(z.string().min(1).max(4096)).min(1).max(30),targetUrls:z.array(z.string().max(2048)).min(1).max(10),changeNote:z.string().min(1).max(2000),hypothesis:z.string().min(1).max(2000),rollbackNote:z.string().min(1).max(2000),implementedAt:z.string().datetime(),confirm:z.literal(true),consent:z.literal(true)}).strict();
export const RecordSchema=z.discriminatedUnion('action',[InterventionSchema,z.object({action:z.literal('comparison'),baselineId:id,postId:id,interventionId:id}).strict(),z.object({action:z.literal('owner_feedback'),note:z.string().min(1).max(2000),consent:z.literal(true)}).strict()]);
export async function trackingReady(){const db=durable();const r=await db.execute(sql`SELECT to_regclass('public.audit_tracking_schema') AS present`);if(!r.rows[0]?.present)throw new ApiError(503,'tracking_schema_unavailable');const v=await db.execute(sql`SELECT version FROM audit_tracking_schema WHERE version=${TRACKING_VERSION} AND ddl_sha256=${NATIVE_TRACKING_DDL_SHA256}`);if(!v.rows.length)throw new ApiError(503,'tracking_schema_unavailable');return db;}
export async function ownedSnapshot(owner:string,domain:string,id:string){const r=await durable().execute(sql`SELECT * FROM audit_snapshots WHERE owner=${owner} AND domain=${domain} AND id=${id}`);if(!r.rows[0])throw new ApiError(404,'Not found');return r.rows[0] as unknown as {id:string;result:AuditResult;created_at:string};}
export async function ownedEvent(owner:string,domain:string,id:string){const r=await durable().execute(sql`SELECT * FROM audit_validation_records WHERE owner=${owner} AND domain=${domain} AND id=${id}`);if(!r.rows[0])throw new ApiError(404,'Not found');return r.rows[0];}
export async function admitCapture(owner:string,domain:string,requestKey:string,payload:object){const db=await trackingReady(),digest=textHash(JSON.stringify(payload)),id=crypto.randomUUID();const r=await db.execute(sql`INSERT INTO audit_validation_records(id,owner,domain,kind,request_key,payload_sha256,data) VALUES(${id},${owner},${domain},'capture_request',${requestKey},${digest},${JSON.stringify(payload)}::jsonb) ON CONFLICT DO NOTHING RETURNING id`);if(r.rows.length)return {id,admitted:true};const existing=await db.execute(sql`SELECT id,payload_sha256 FROM audit_validation_records WHERE owner=${owner} AND domain=${domain} AND kind='capture_request' AND request_key=${requestKey}`);if(!existing.rows[0]||existing.rows[0].payload_sha256!==digest)throw new ApiError(409,'idempotency_payload_conflict');return {id:String(existing.rows[0].id),admitted:false};}
export async function captureState(owner:string,domain:string,requestId:string){const r=await durable().execute(sql`SELECT kind,post_snapshot_id,data,created_at FROM audit_validation_records WHERE request_id=${requestId} AND owner=${owner} AND domain=${domain}`);return r.rows[0]||{kind:'capture_request',state:'UNKNOWN',reason:'pending_or_outcome_unknown_no_automatic_retry'};}
export async function finishCapture(owner:string,domain:string,requestId:string,result:AuditResult|null,failure:object|null){const id=crypto.randomUUID();const r=await durable().execute(sql`SELECT audit_native_finish(${requestId},${owner},${domain},${id},${result?JSON.stringify({...result,trackingCapture:{requestId}}):null}::jsonb,${failure?JSON.stringify(failure):null}::jsonb) AS status`);return {snapshotId:r.rows[0]?.status==='completed'?id:null,status:r.rows[0]?.status};}
export async function appendRecord(owner:string,domain:string,input:z.infer<typeof RecordSchema>){let data:object=input,baseline:string|null=null,post:string|null=null,intervention:string|null=null;
 if(input.action==='intervention'){
  const b=await ownedSnapshot(owner,domain,input.baselineId),bounds=acquisitionBounds(b.result),time=Date.parse(input.implementedAt);
  if(!bounds||!Number.isFinite(time)||time<=bounds.end||time<=Date.parse(b.created_at)||time>Date.now())throw new ApiError(400,'implementation_chronology_invalid');
  for(const url of input.targetUrls)if(ownedDomain(url)!==domain)throw new ApiError(400,'target_scope_mismatch');
  const ids=b.result.trackingEvidence?.checks.filter(c=>c.state==='FAIL').map(c=>c.checkId)||[];if(input.checkIds.some(c=>!ids.includes(c)))throw new ApiError(400,'only_observed_baseline_defects_can_be_targeted');
  baseline=input.baselineId;data={...input,schemaVersion:TRACKING_VERSION,baselineDigest:textHash(JSON.stringify(b.result)),confirmation:{confirmed:true,statementVersion:'owner-implementation-v1',confirmedAt:new Date().toISOString(),actorOwner:owner,independent:false}};
 }else if(input.action==='comparison'){
  if(input.baselineId===input.postId)throw new ApiError(400,'self_comparison');const b=await ownedSnapshot(owner,domain,input.baselineId),p=await ownedSnapshot(owner,domain,input.postId),i=await ownedEvent(owner,domain,input.interventionId);
  if(i.kind!=='intervention'||i.baseline_snapshot_id!==b.id)throw new ApiError(400,'intervention_mismatch');
  const requestId=(p.result as AuditResult&{trackingCapture?:{requestId:string}}).trackingCapture?.requestId;if(!requestId)throw new ApiError(400,'post_not_authoritative_retest');const request=await ownedEvent(owner,domain,requestId),requestData=request.data as {action?:string;baselineId?:string;interventionId?:string};if(request.kind!=='capture_request'||requestData.action!=='retest'||requestData.baselineId!==b.id||requestData.interventionId!==i.id)throw new ApiError(400,'post_retest_binding_mismatch');
  const d=i.data as {checkIds:string[];implementedAt:string};const pb=acquisitionBounds(p.result),bb=acquisitionBounds(b.result),implemented=Date.parse(d.implementedAt);if(!pb||!bb||!Number.isFinite(implemented)||implemented<=bb.end||pb.start<=implemented||pb.end>Date.now())throw new ApiError(400,'retest_chronology_invalid');
  baseline=b.id;post=p.id;intervention=String(i.id);data={schemaVersion:TRACKING_VERSION,comparatorVersion:'atomic-pairs-v1',baselineDigest:textHash(JSON.stringify(b.result)),postDigest:textHash(JSON.stringify(p.result)),rows:pairChecks(b.result,p.result,d.checkIds),aggregateComparable:false,reason:'unrepresented_weighted_dependencies_not_measured'};
 }
 if(input.action==='comparison'){const existing=await durable().execute(sql`SELECT id FROM audit_validation_records WHERE owner=${owner} AND domain=${domain} AND kind='comparison' AND intervention_id=${intervention} AND post_snapshot_id=${post}`);if(existing.rows.length)return {recordId:String(existing.rows[0].id),replayed:true};}
 const recordId=crypto.randomUUID();await durable().execute(sql`INSERT INTO audit_validation_records(id,owner,domain,kind,baseline_snapshot_id,post_snapshot_id,intervention_id,data) VALUES(${recordId},${owner},${domain},${input.action},${baseline},${post},${intervention},${JSON.stringify(data)}::jsonb)`);return {recordId};
}
