import { tenant, apiFailure } from "@/lib/tenant";
export async function GET() {
  try { await tenant(); return Response.json({ connected: false, repos: [], mutationEnabled: false, reason: "GitHub PR workflow disabled pending approved repository and ledger flow" }); }
  catch (error) { return apiFailure(error); }
}
