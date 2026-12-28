import { tenant, apiFailure } from "@/lib/tenant";
export async function GET() {
  try { await tenant(); return Response.json({ credits: 0, subscription: false, freeAuditsUsed: [], earlyAccess: true, billingEnabled: false }); }
  catch (error) { return apiFailure(error); }
}
