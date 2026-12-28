import {sql} from 'drizzle-orm';
import {tenant,jsonBody,apiFailure,ApiError} from '@/lib/tenant';
import {ownedDomain,trackingReady,RecordSchema,appendRecord} from '@/lib/tracking-store';
import {storedGateSummary} from '@/lib/tracking-evaluation';
import {boundedLimit} from '@/lib/safety';
import {decodeCursor,encodeCursor} from '@/lib/tracking-cursor';
export const runtime='nodejs';
type Context={params:Promise<{domain:string}>};
function response(value:unknown,status=200){return Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});}
function fail(e:unknown){const r=apiFailure(e);r.headers.set('Cache-Control','private, no-store');return r;}
export async function GET(req:Request,{params}:Context){try{const {owner}=await tenant(),domain=ownedDomain((await params).domain),db=await trackingReady(),u=new URL(req.url),limit=boundedLimit(u.searchParams.get('limit')),c=decodeCursor(u.searchParams.get('cursor')),baseline=u.searchParams.get('baselineId');if(baseline&&! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(baseline))throw new ApiError(400,'Invalid baseline ID');const r=await db.execute(sql`SELECT * FROM audit_validation_records WHERE owner=${owner} AND domain=${domain} ${baseline?sql`AND (baseline_snapshot_id=${baseline} OR data->>'baselineId'=${baseline})`:sql``} ${c?sql`AND (created_at,id)<(${c.time}::timestamptz,${c.id})`:sql``} ORDER BY created_at DESC,id DESC LIMIT ${limit}`);const last=r.rows.at(-1);return response({records:r.rows,nextCursor:last&&r.rows.length===limit?encodeCursor(last.created_at,last.id):null,gates:await storedGateSummary(owner,domain),authority:'signed operator dossiers only; external cohorts and provider estimator not eligible'});}catch(e){return fail(e);}}
export async function POST(req:Request,{params}:Context){try{const {owner}=await tenant();if(req.headers.get('origin')!==new URL(process.env.AUTH_URL||req.url).origin)throw new ApiError(403,'Same-origin confirmation required');const input=RecordSchema.parse(await jsonBody(req)),domain=ownedDomain((await params).domain);await trackingReady();return response(await appendRecord(owner,domain,input),201);}catch(e){return fail(e);}}
