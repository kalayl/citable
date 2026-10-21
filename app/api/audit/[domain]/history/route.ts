import { LEGACY_NOTICE } from "@/lib/audit-measurement";
import {sql} from 'drizzle-orm';
import {tenant,jsonBody,apiFailure,ApiError} from '@/lib/tenant';
import {boundedLimit,safeUrl} from '@/lib/safety';
import {durable} from '@/lib/monitoring-store';
import {runAudit} from '@/lib/audit';
import {ownedDomain,trackingReady,CaptureSchema,ownedSnapshot,ownedEvent,admitCapture,captureState,finishCapture,OWNED_HOSTS,TRACKING_VERSION} from '@/lib/tracking-store';
import {privateReport} from '@/lib/report-entitlement';
import {checkRateLimit,getClientIp} from '@/lib/ratelimit';
import {validateFrozenPanel} from '@/lib/audit-panel';
import {decodeCursor,encodeCursor} from '@/lib/tracking-cursor';
import {acquisitionBounds} from '@/lib/audit-checks';
export const runtime='nodejs';export const maxDuration=60;
type Context={params:Promise<{domain:string}>};
export function privateResponse(value:unknown,status=200){return Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});}
function failure(e:unknown){const r=apiFailure(e);r.headers.set('Cache-Control','private, no-store');return r;}
export async function GET(req:Request,{params}:Context){try{const {owner}=await tenant(),domain=safeUrl((await params).domain).hostname,u=new URL(req.url),snapshotId=u.searchParams.get('snapshotId');if(snapshotId){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(snapshotId))throw new ApiError(400,'Invalid snapshot ID');const s=await ownedSnapshot(owner,domain,snapshotId);return privateResponse({id:s.id,createdAt:s.created_at,result:await privateReport(req,s.result)});}
 const limit=boundedLimit(u.searchParams.get('limit')),c=decodeCursor(u.searchParams.get('cursor')); const r=await durable().execute(sql`SELECT id,overall_score AS "overallScore",category_scores AS "categoryScores",created_at AS "createdAt",result->'methodology' AS methodology,result->'trackingEvidence'->'checks' AS checks,result->>'crawledAt' AS "crawledAt" FROM audit_snapshots WHERE owner=${owner} AND domain=${domain} ${c?sql`AND (created_at,id)<(${c.time}::timestamptz,${c.id})`:sql``} ORDER BY created_at DESC,id DESC LIMIT ${limit}`);
 const response=privateResponse(r.rows.map(row=>({...row,legacyScoreNotice:LEGACY_NOTICE,measurementStatus:"Historical projection: full bounded measurement requires snapshot details; no inferred pass"})));const last=r.rows.at(-1);if(last&&r.rows.length===limit)response.headers.set('X-Next-Cursor',encodeCursor(last.createdAt,last.id));return response;
 }catch(e){return failure(e);}}
export async function POST(req:Request,{params}:Context){try{const {owner}=await tenant();const origin=req.headers.get('origin');if(!origin||origin!==new URL(process.env.AUTH_URL||req.url).origin)throw new ApiError(403,'Same-origin confirmation required');const input=CaptureSchema.parse(await jsonBody(req)),domain=ownedDomain((await params).domain);await trackingReady();
 let panel:string[]|undefined;let bound:object={schemaVersion:TRACKING_VERSION,...input,method:'native-inputs-v1'};
 if(input.action==='retest'){const b=await ownedSnapshot(owner,domain,input.baselineId),i=await ownedEvent(owner,domain,input.interventionId);if(i.kind!=='intervention'||i.baseline_snapshot_id!==b.id)throw new ApiError(400,'intervention_mismatch');const bounds=acquisitionBounds(b.result),implemented=Date.parse((i.data as {implementedAt:string}).implementedAt);if(!bounds||!Number.isFinite(implemented)||implemented<=bounds.end||implemented>=Date.now())throw new ApiError(400,'retest_chronology_invalid');panel=b.result.methodology?.panel?.selected;if(!panel||!b.result.trackingEvidence)throw new ApiError(409,'legacy_panel_or_atomic_receipts_unavailable');validateFrozenPanel(`https://${domain}`,panel);for(const url of panel)if(ownedDomain(url)!==domain)throw new ApiError(400,'panel_scope_mismatch');bound={...bound,panel};}
 const admission=await admitCapture(owner,domain,input.requestKey,bound);if(!admission.admitted)return privateResponse({requestId:admission.id,...await captureState(owner,domain,admission.id)},202);
 if(!(await checkRateLimit(getClientIp(req),false)).success){await finishCapture(owner,domain,admission.id,null,{code:'limiter_unavailable',state:'UNKNOWN'});throw new ApiError(503,'Audit admission limiter unavailable');}
 let result;try{result=await runAudit(`https://${domain}`,{fresh:true,panelUrls:panel,ownedHosts:OWNED_HOSTS,noCache:true});}catch(e){await finishCapture(owner,domain,admission.id,null,{code:e instanceof Error?e.name:'unknown',state:'UNKNOWN'});throw new ApiError(503,'capture_failed_unknown');}
 // A lost database acknowledgment is outcome UNKNOWN. Never mark failure or retry
 // the external request after terminalization was submitted.
 const done=await finishCapture(owner,domain,admission.id,result,null);return privateResponse({requestId:admission.id,...done,result:await privateReport(req,result)},201);
 }catch(e){return failure(e);}}
export async function DELETE(req:Request){try{await tenant();await jsonBody(req);throw new ApiError(409,'immutable_history; privacy erasure requires separate privileged review');}catch(e){return failure(e);}}
