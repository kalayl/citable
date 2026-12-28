import { after } from "next/server";
import { createWatch, deleteWatch, removeEmail, runDue, setEmail, setFrequency, viewWatch, WatchProblem, type Frequency } from "@/lib/watch";
import { answer, body, ok, slowDown, watchId } from "@/lib/watch-api";
import { makeToken } from "@/lib/watch-token";

export const runtime = "nodejs";
export const maxDuration = 120;
const often = (value: unknown): Frequency => { if (value === "daily" || value === "weekly") return value; throw new WatchProblem("Choose daily or weekly."); };

export const POST = (req: Request) => answer(async () => {
  const data = await body(req);
  await slowDown(req, "watch", 5);
  const { id, domain } = await createWatch(String(data.site ?? ""), often(data.frequency ?? "weekly"));
  let email: string | null = null;
  // The site is watched either way, so a mistyped address is reported without losing the link.
  if (data.email) try { email = await setEmail(id, String(data.email)); } catch (error) { if (!(error instanceof WatchProblem)) throw error; email = error.message; }
  after(() => runDue(undefined, id));
  return ok({ token: makeToken(id, "open"), domain, email });
});
export const GET = (req: Request) => answer(async () => {
  const view = await viewWatch(watchId(req));
  if (!view) throw new WatchProblem("This site is no longer watched.", 404);
  return ok(view);
});
export const PATCH = (req: Request) => answer(async () => {
  const id = watchId(req), data = await body(req);
  await slowDown(req, "watch-edit", 20);
  if (data.frequency !== undefined) await setFrequency(id, often(data.frequency));
  if (data.email === null) await removeEmail(id);
  return ok({ email: typeof data.email === "string" ? await setEmail(id, data.email) : null });
});
export const DELETE = (req: Request) => answer(async () => { await deleteWatch(watchId(req)); return ok({ deleted: true }); });
