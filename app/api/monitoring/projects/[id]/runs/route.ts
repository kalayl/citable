import { sql } from 'drizzle-orm';
import { tenant,jsonBody,apiFailure } from '@/lib/tenant';
import { durable,enqueue,ownedProject } from '@/lib/monitoring-store';
import { KeySchema } from '@/lib/monitoring';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){try{const {owner}=await tenant(),{id}=await params,{idempotencyKey}=KeySchema.parse(await jsonBody(req));return Response.json(await enqueue(owner,id,idempotencyKey),{status:202});}catch(e){return apiFailure(e);}}
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){try{const {owner}=await tenant(),{id}=await params;await ownedProject(owner,id);const r=await durable().execute(sql`SELECT r.*, (SELECT count(*) FROM monitoring_jobs j WHERE j.run_id=r.id AND j.status IN ('ok','partial','no_overview','search_not_triggered','failed','expired','uncertain_submission','blocked_access')) AS terminal FROM monitoring_runs r WHERE project_id=${id} AND owner=${owner} ORDER BY created_at DESC LIMIT 50`);return Response.json(r.rows);}catch(e){return apiFailure(e);}}
