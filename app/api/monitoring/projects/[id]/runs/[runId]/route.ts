import { tenant,apiFailure } from '@/lib/tenant';
import { runEvidence } from '@/lib/monitoring-store';
export async function GET(_req:Request,{params}:{params:Promise<{id:string;runId:string}>}){try{const {owner}=await tenant(),{id,runId}=await params;return Response.json(await runEvidence(owner,id,runId));}catch(e){return apiFailure(e);}}
