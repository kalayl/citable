import { surfaceAvailability } from '@/lib/monitoring';
export async function GET(){return Response.json({surfaces:surfaceAvailability(),billing:'unavailable',providerReceipts:'not_verified'});}
