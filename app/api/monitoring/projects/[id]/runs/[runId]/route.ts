import { tenant,apiFailure } from '@/lib/tenant';
import { runEvidence } from '@/lib/monitoring-store';
import { MonitoringSchema } from '@/lib/monitoring';
import { metrics, opportunities, type EvidenceJob } from '@/lib/monitoring-metrics';
export async function GET(_req:Request,{params}:{params:Promise<{id:string;runId:string}>}){try{const {owner}=await tenant(),{id,runId}=await params;const r=await runEvidence(owner,id,runId),config=MonitoringSchema.parse(r.snapshot),jobs=r.jobs as unknown as EvidenceJob[];return Response.json({...r,metrics:metrics(jobs,config),opportunities:opportunities(jobs,config)},{headers:{'cache-control':'private, no-store'}});}catch(e){return apiFailure(e);}}
