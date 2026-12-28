import { after } from "next/server";
import { checkSoon, runDue } from "@/lib/watch";
import { answer, ok, slowDown, watchId } from "@/lib/watch-api";

export const runtime = "nodejs";
export const maxDuration = 120;
export const POST = (req: Request) => answer(async () => {
  const id = watchId(req);
  await slowDown(req, "watch-edit", 20);
  const started = await checkSoon(id);
  if (started) after(() => runDue(undefined, id));
  return ok({ started });
});
