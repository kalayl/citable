import { gunzipSync } from "node:zlib";
import { MAX_BYTES, receive } from "@/lib/visit-tracking";
import { readToken } from "@/lib/watch-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The address holds a key that can only add visits to one watched site. It can't open the site's page or read anything. */
export async function POST(req: Request) {
  const id = readToken(new URL(req.url).searchParams.get("key"), "visits");
  if (!id) return say(401, { error: "This address isn't right. Copy it again from your private page." });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return say(413, { error: "Send less than 4 MB at a time." });
  try {
    let bytes = Buffer.from(await req.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes, { maxOutputLength: 40_000_000 });
    const counted = await receive(id, bytes.toString("utf8"));
    return counted === null ? say(410, { error: "This site is no longer watched." }) : say(200, { counted });
  } catch (error) {
    console.error("[visits] not counted:", error instanceof Error ? error.name : "unknown");
    return say(503, { error: "Those visits weren't counted. Try again in a minute." });
  }
}
