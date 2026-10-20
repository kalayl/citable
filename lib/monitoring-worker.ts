import { sql } from "drizzle-orm";
import { BrightDataCollector } from "./collectors/brightdata";
import { CollectorError, type Collector } from "./collectors/types";
import { monitoringActivation, MonitoringSchema } from "./monitoring";
import { durable, claimJob, startAttempt, finishJob, enqueue, reconcileRuns, type Job } from "./monitoring-store";
export async function executeJob(job:Job,collector:Collector) {
 const operation=job.status==="queued"?"submit":"poll",attempt=await startAttempt(job,operation);
 try {
  const result=operation==="submit"?await collector.submit(job.input):await collector.poll(job.input,job.snapshot_id!,job.request||{});
  if(result.kind==="snapshot")await finishJob(job,attempt,"submitted",{snapshotId:result.snapshotId,request:result.request});
  else if(result.kind==="pending")await finishJob(job,attempt,"collecting",{},result.retryAfter);
  else await finishJob(job,attempt,result.observation.status,{rawSha256:result.observation.provenance.rawSha256},60,result.observation);
 } catch(error) {
  const e=error instanceof CollectorError?error:new CollectorError("parser_or_runtime_error",operation==="submit");
  // No POST retry even for 429/5xx. GET may resume, within the durable 48-poll/24h limits.
  const status=operation==="submit"?(e.uncertain?"uncertain_submission":e.code==="blocked_access"?"blocked_access":"failed"):e.code==="blocked_access"?"blocked_access":"collecting";
  await finishJob(job,attempt,status,{code:e.code,uncertain:e.uncertain,humanReviewRequired:status==="uncertain_submission"},e.retryAfter);
 }
}
export async function monitoringTick() {
 const db=durable(),id=crypto.randomUUID();await db.execute(sql`INSERT INTO monitoring_cron_receipts(id,status,release_sha) VALUES(${id},'started',${process.env.VERCEL_GIT_COMMIT_SHA||process.env.RELEASE_SHA||null})`);
 let jobs=0,schedules=0,scheduleFailures=0;
 try {
  const caps=monitoringActivation();if(!caps){await db.execute(sql`UPDATE monitoring_cron_receipts SET status='unconfigured',error_code='activation_missing',finished_at=now() WHERE id=${id}`);return {id,status:"unconfigured",jobs,schedules};}
  const due=await db.execute(sql`WITH due AS (SELECT s.project_id FROM monitoring_schedules s WHERE enabled=true AND next_run_at<=now() AND (lease_until IS NULL OR lease_until<now()) ORDER BY next_run_at LIMIT 3 FOR UPDATE SKIP LOCKED) UPDATE monitoring_schedules s SET lease_token=${id},lease_until=now()+interval '90 seconds' FROM due WHERE s.project_id=due.project_id RETURNING s.*`);
  for(const s of due.rows){try{const p=await db.execute(sql`SELECT config FROM visibility_projects WHERE id=${s.project_id} AND owner=${s.owner}`);const r=await enqueue(String(s.owner),String(s.project_id),`schedule:${new Date(s.next_run_at as string).toISOString()}`,MonitoringSchema.parse(p.rows[0]?.config));await db.execute(sql`UPDATE monitoring_schedules SET next_run_at=now()+interval '1 day',last_run_id=${r.id},last_error=NULL,lease_token=NULL,lease_until=NULL WHERE project_id=${s.project_id} AND lease_token=${id}`);schedules++;}catch{scheduleFailures++;await db.execute(sql`UPDATE monitoring_schedules SET next_run_at=now()+interval '1 hour',last_error='enqueue_failed',lease_token=NULL,lease_until=NULL WHERE project_id=${s.project_id} AND lease_token=${id}`);}}
  // One job per function invocation: bounded 20-second provider call, no sleep/poll loops.
  const job=await claimJob(crypto.randomUUID(),caps.globalConcurrency,caps.tenantConcurrency);
  if(job){await executeJob(job,new BrightDataCollector(process.env.BRIGHT_DATA_API_KEY!,process.env.BRIGHT_DATA_SERP_ZONE));jobs++;}
  await reconcileRuns();
  const status=scheduleFailures?"partial":"ok";
  await db.execute(sql`UPDATE monitoring_cron_receipts SET status=${status},error_code=${scheduleFailures?"schedule_enqueue_failed":null},jobs=${jobs},schedules=${schedules},finished_at=now() WHERE id=${id}`);return {id,status,jobs,schedules,scheduleFailures};
 }catch{await db.execute(sql`UPDATE monitoring_cron_receipts SET status='failed',error_code='worker_unavailable',jobs=${jobs},schedules=${schedules},finished_at=now() WHERE id=${id}`);throw new Error("Monitoring worker unavailable");}
}
