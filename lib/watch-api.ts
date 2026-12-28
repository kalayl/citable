import { checkRateLimit, getClientIp } from "./ratelimit";
import { StoreUnavailable } from "./store";
import { WatchProblem } from "./watch";
import { readToken, type Purpose } from "./watch-token";

const problem = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
export const ok = (body: object) => Response.json(body, { headers: { "Cache-Control": "no-store" } });
/** Private links travel in a header, so they stay out of addresses and logs. */
export function watchId(req: Request, purpose: Purpose = "open"): string {
  const id = readToken(req.headers.get("authorization")?.replace(/^Bearer /, ""), purpose);
  if (!id) throw new WatchProblem("This private link isn't right. Open it again from your bookmark or email.", 401);
  return id;
}
export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 20_000) throw new WatchProblem("That's too much to send at once.", 413);
  try { const data = JSON.parse(text); if (data && typeof data === "object" && !Array.isArray(data)) return data; } catch { /* Handled below. */ }
  throw new WatchProblem("We couldn't read that request.");
}
export async function slowDown(req: Request, bucket: string, max: number) {
  const limit = await checkRateLimit(getClientIp(req), false, { bucket, max });
  if (!limit.success) throw limit.reason === "quota" ? new WatchProblem("Too many requests at once. Wait a minute, then try again.", 429) : new WatchProblem("This is unavailable for a moment. Try again in a minute.", 503);
}
export async function answer(work: () => Promise<Response>): Promise<Response> {
  try { return await work(); } catch (error) {
    if (error instanceof WatchProblem) return problem(error.message, error.status);
    console.error("[watch] request failed:", error instanceof Error ? error.name : "unknown");
    return problem(error instanceof StoreUnavailable ? "Watching sites isn't available here." : "Something went wrong on our side. Try again in a minute.", 503);
  }
}
