export async function GET() {
  return Response.json({ service: "llmscore", status: "alive", readiness: "not_verified", methodology: "heuristic readiness and opt-in provider API panels; no consumer ChatGPT or AI Overviews monitoring" });
}
