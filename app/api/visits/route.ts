import { isIP } from "node:net";
import { checkAddresses } from "@/lib/address-lists";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { VISITORS } from "@/lib/visits";

export const runtime = "nodejs";
export const maxDuration = 30;
const MAX = 5000, TOKENS = new Set(VISITORS.map(v => v.token));

/** Says whether each address is on its company's published list. Nothing sent here is stored or logged. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { visitors?: unknown } | null;
  const list = body?.visitors;
  if (!Array.isArray(list) || !list.length || list.length > MAX || !list.every((v): v is { token: string; address: string } => !!v && TOKENS.has(v.token) && typeof v.address === "string" && isIP(v.address) > 0))
    return Response.json({ error: "Send 1 to 5000 visitors, each with a crawler name and an address." }, { status: 400 });
  const limit = await checkRateLimit(getClientIp(req), false, { bucket: "visits", max: 10 });
  if (!limit.success) return Response.json({ error: limit.reason === "quota" ? "Too many checks at once. Wait a minute, then try again." : "Checks are unavailable for a moment. Try again in a minute." }, { status: limit.reason === "quota" ? 429 : 503 });
  return Response.json({ answers: await checkAddresses(list.map(({ token, address }) => ({ token, address }))) }, { headers: { "Cache-Control": "no-store" } });
}
