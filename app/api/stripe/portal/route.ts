import { tenant, apiFailure } from "@/lib/tenant";
export async function POST() {
  try { await tenant(); return Response.json({ error: "Billing portal disabled pending verified account binding and durable ledger migration", earlyAccess: true }, { status: 503 }); }
  catch (error) { return apiFailure(error); }
}
