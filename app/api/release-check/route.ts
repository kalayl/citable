import { checkRelease, ReleaseAddress, releaseText } from "@/lib/release-check";
import { StayOut } from "@/lib/site-reading";
import { slowDown } from "@/lib/watch-api";
import { WatchProblem } from "@/lib/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
const headers = { "Cache-Control": "no-store" };

/** For the page (JSON) and for a build step (a form, answered in plain text). In plain text, 200 means carry on and 422 means stop. */
export async function POST(req: Request) {
  const plain = !!req.headers.get("accept")?.startsWith("text/plain");
  const say = (text: string, status: number) => plain ? new Response(`${text}\n`, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } }) : Response.json({ error: text }, { status, headers });
  try {
    await slowDown(req, "release", 20);
    const raw = await req.text();
    if (raw.length > 400_000) return say("That's too much to send at once.", 413);
    let sent: Record<string, unknown> = {};
    if (req.headers.get("content-type")?.includes("json")) { try { sent = Object(JSON.parse(raw)); } catch { return say("We couldn't read that request.", 400); } }
    else sent = Object.fromEntries(new URLSearchParams(raw));
    const text = (key: string, max: number) => typeof sent[key] === "string" && (sent[key] as string).length <= max ? sent[key] as string : undefined;
    const result = await checkRelease({ live: text("live", 2048)?.trim() || undefined, preview: text("preview", 2048)?.trim() || undefined, robots: text("robots", 100_000) });
    return plain ? new Response(releaseText(result), { status: result.status === "pass" ? 200 : 422, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } }) : Response.json(result, { headers });
  } catch (error) {
    if (error instanceof ReleaseAddress) return say(error.message, plain ? 422 : 400);
    if (error instanceof StayOut) return say("The live site's robots.txt asks LLMScoreBot to stay out, so we can't check it.", plain ? 422 : 409);
    if (error instanceof WatchProblem) return say(error.message, error.status);
    console.error("[release] check failed:", error instanceof Error ? error.name : "unknown");
    return say("The check failed on our side. Try again in a minute.", 503);
  }
}
