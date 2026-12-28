import { askDue, track } from "@/lib/mentions"; import { query } from "@/lib/store"; import { readToken } from "@/lib/watch-token";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 300;
/** Preview only, behind Vercel's own sign-in, and never merged. */
export async function POST(req: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const { token, ...data } = await req.json(), id = readToken(token, "open"); if (!id) return new Response(null, { status: 401 });
  await track(id, data, "probe@llmscore.io"); const t = Date.now(), kept = await askDue(undefined, id);
  return Response.json({ kept, ms: Date.now() - t, spend: await query("SELECT * FROM ai_spend") });
}
