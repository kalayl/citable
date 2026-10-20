import {integrationContext} from './test-integration-context';
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { ApiError } from "./tenant";
import { MonitoringSchema, monitoringActivation, units, type MonitoringConfig } from "./monitoring";
import { type CollectionInput, type Observation } from "./collectors/types";
export function durable() { const test=integrationContext();if(test)return {execute:test.execute};const db=getDb();if(!db)throw new ApiError(503,"Durable database required; no memory monitoring fallback");return db; }
export async function ownedProject(owner:string,id:string) { const result=await durable().execute(sql`SELECT * FROM visibility_projects WHERE id=${id} AND owner=${owner}`);if(!result.rows[0])throw new ApiError(404,"Not found");return result.rows[0]; }
export async function enqueue(owner:string,projectId:string,key:string,config?:MonitoringConfig) {
 const project=await ownedProject(owner,projectId), snapshot=config||MonitoringSchema.parse(project.config);
 const caps=monitoringActivation();if(!caps)throw new ApiError(503,"Consumer monitoring unconfigured; no requests sent");
 if(snapshot.surfaces.includes("google_ai_overview")&&!process.env.BRIGHT_DATA_SERP_ZONE)throw new ApiError(503,"Google SERP zone unconfigured; no requests sent");
 const result=await durable().execute(sql`SELECT * FROM monitoring_enqueue(${crypto.randomUUID()},${projectId},${owner},${key},${JSON.stringify(snapshot)}::jsonb,${JSON.stringify(units(snapshot))}::jsonb,${JSON.stringify(caps)}::jsonb)`);
 if(!result.rows[0])throw new ApiError(404,"Not found");if(result.rows[0].status==="budget_exhausted")throw new ApiError(429,"Tenant/provider/global daily reservation exhausted; no requests sent");return result.rows[0];
}
export interface Job { id:string;run_id:string;project_id:string;owner:string;input:CollectionInput;status:string;snapshot_id:string|null;request:object|null;polls:number;lease_token:string }
export async function claimJob(token:string,global:number,tenant:number) { const r=await durable().execute(sql`SELECT * FROM monitoring_claim(${token},${global},${tenant})`);return r.rows[0] as unknown as Job|undefined; }
export async function startAttempt(job:Job,operation:"submit"|"poll") {
 const id=crypto.randomUUID();
 if(operation==='submit'){const caps=monitoringActivation();if(!caps)throw new ApiError(503,'Activation unavailable at dispatch');const r=await durable().execute(sql`SELECT public.monitoring_dispatch(${job.id},${job.lease_token},${id},${caps.requestMicros},${caps.dailyUnits},${caps.dailyMicros}) AS status`);if(r.rows[0]?.status!=='authorized')throw new ApiError(409,String(r.rows[0]?.status||'Dispatch unavailable'));return id;}
 const r=await durable().execute(sql`WITH held AS (UPDATE monitoring_jobs SET status='collecting',polls=polls+1 WHERE id=${job.id} AND lease_token=${job.lease_token} AND lease_until>now() AND status=${job.status} RETURNING id) INSERT INTO monitoring_attempts(id,job_id,operation,status) SELECT ${id},id,${operation},'started' FROM held RETURNING id`);if(!r.rows.length)throw new ApiError(409,"Lease unavailable");return id;
}
export function finishJobSQL(job:Job,attempt:string,status:string,receipt:object,nextSeconds=60,observation?:Observation) {
 return sql`WITH held AS (UPDATE monitoring_jobs SET status=${status},snapshot_id=coalesce(${(receipt as {snapshotId?:string}).snapshotId||null},snapshot_id),request=coalesce(${(receipt as {request?:object}).request?JSON.stringify((receipt as {request?:object}).request):null}::jsonb,request),due_at=now()+${Math.min(3600,Math.max(30,nextSeconds))}*interval '1 second',last_error=${(receipt as {code?:string}).code||null},lease_token=NULL,lease_until=NULL WHERE id=${job.id} AND lease_token=${job.lease_token} AND lease_until>now() AND status=${job.status==='queued'?'submitting':'collecting'} RETURNING *),attempt_done AS (UPDATE monitoring_attempts SET status=${status},receipt=${JSON.stringify(receipt)}::jsonb,finished_at=now() WHERE id=${attempt} AND EXISTS(SELECT 1 FROM held)), saved AS (INSERT INTO monitoring_evidence(job_id,run_id,project_id,owner,observation,raw,raw_sha256,parser_version) SELECT id,run_id,project_id,owner,${JSON.stringify(observation?{...observation,raw:undefined}:null)}::jsonb,${observation?.raw||""},${observation?.provenance.rawSha256||""},${observation?.provenance.parserVersion||""} FROM held WHERE ${Boolean(observation)} ON CONFLICT(job_id) DO NOTHING RETURNING job_id), reviewed AS (INSERT INTO monitoring_parser_reviews(id,job_id,owner,parser_version,flags) SELECT ${crypto.randomUUID()},id,owner,${observation?.provenance.parserVersion||""},${JSON.stringify(observation?.qa||[])}::jsonb FROM held WHERE ${Boolean(observation?.qa.length)} ON CONFLICT(job_id,parser_version) DO NOTHING RETURNING id) SELECT id FROM held`;
}
export async function finishJob(job:Job,attempt:string,status:string,receipt:object,nextSeconds=60,observation?:Observation){const result=await durable().execute(finishJobSQL(job,attempt,status,receipt,nextSeconds,observation));return result.rows.length>0;}
export async function runEvidence(owner:string,project:string,run:string,includeRaw=false) {
 const db=durable(),r=await db.execute(sql`SELECT * FROM monitoring_runs WHERE id=${run} AND project_id=${project} AND owner=${owner}`);if(!r.rows[0])throw new ApiError(404,"Not found");
 const jobs=await db.execute(sql`SELECT j.id,j.status,j.input,j.polls,j.due_at,j.deadline_at,j.last_error,j.snapshot_id,e.observation${includeRaw?sql`,e.raw`:sql``} FROM monitoring_jobs j LEFT JOIN monitoring_evidence e ON e.job_id=j.id AND e.owner=j.owner WHERE j.run_id=${run} AND j.project_id=${project} AND j.owner=${owner} ORDER BY j.id`);
 return {...r.rows[0], snapshot:r.rows[0].snapshot, created_at:r.rows[0].created_at, jobs:jobs.rows};
}
export async function reconcileRuns() { await durable().execute(sql`UPDATE monitoring_runs r SET status=CASE WHEN EXISTS(SELECT 1 FROM monitoring_jobs j WHERE j.run_id=r.id AND j.status IN ('queued','submitting','submitted','collecting')) THEN 'collecting' WHEN NOT EXISTS(SELECT 1 FROM monitoring_jobs j WHERE j.run_id=r.id AND j.status NOT IN ('ok','no_overview','search_not_triggered')) THEN 'complete' ELSE 'partial' END WHERE r.status IN ('queued','collecting')`); }
