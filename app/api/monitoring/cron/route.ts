import { timingSafeEqual } from 'node:crypto';
import { monitoringTick } from '@/lib/monitoring-worker';
import { apiFailure } from '@/lib/tenant';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:Request){const secret=process.env.MONITORING_CRON_SECRET;const supplied=req.headers.get('authorization')||'';const expected=`Bearer ${secret}`;if(!secret||secret.length<32||supplied.length!==expected.length||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return Response.json({error:'Unauthorized'},{status:401});try{const receipt=await monitoringTick();return Response.json(receipt,{status:receipt.status==='unconfigured'?503:200});}catch(e){return apiFailure(e);}}
