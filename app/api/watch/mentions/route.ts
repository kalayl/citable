import { after } from "next/server";
import { auth } from "@/auth";
import { askDue, stopTracking, track } from "@/lib/mentions";
import { answer, body, ok, slowDown, watchId } from "@/lib/watch-api";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 300;
export const POST = (req: Request) => answer(async () => {
  const id = watchId(req), data = await body(req);
  await slowDown(req, "mentions", 5);
  await track(id, data, (await auth().catch(() => null))?.user?.email ?? null);
  after(() => askDue(undefined, id));
  return ok({ tracking: true });
});
export const DELETE = (req: Request) => answer(async () => { await stopTracking(watchId(req)); return ok({ tracking: false }); });
