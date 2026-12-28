import { sql } from 'drizzle-orm';
import { tenant,jsonBody,apiFailure,ApiError } from '@/lib/tenant';
import { MonitoringSchema } from '@/lib/monitoring';
import { durable } from '@/lib/monitoring-store';
export async function GET(){try{const {owner}=await tenant();const r=await durable().execute(sql`SELECT * FROM visibility_projects WHERE owner=${owner} AND config ? 'surfaces' ORDER BY created_at DESC LIMIT 5`);return Response.json(r.rows);}catch(e){return apiFailure(e);}}
export async function POST(req:Request){try{const {owner}=await tenant(),config=MonitoringSchema.parse(await jsonBody(req)),id=crypto.randomUUID();const r=await durable().execute(sql`WITH lock AS (SELECT pg_advisory_xact_lock(hashtextextended(${owner},0))), quota AS (SELECT count(*) n FROM visibility_projects,lock WHERE owner=${owner}) INSERT INTO visibility_projects(id,owner,config) SELECT ${id},${owner},${JSON.stringify(config)}::jsonb FROM quota WHERE n<5 RETURNING id`);if(!r.rows.length)throw new ApiError(429,'Five project preview limit');return Response.json({id},{status:201});}catch(e){return apiFailure(e);}}
