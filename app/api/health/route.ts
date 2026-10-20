import {readiness} from '@/lib/readiness';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){return Response.json(await readiness(),{headers:{'cache-control':'no-store'}});}
