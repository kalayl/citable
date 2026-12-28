import { removeEmail, WatchProblem } from "@/lib/watch";
import { answer, ok } from "@/lib/watch-api";
import { readToken } from "@/lib/watch-token";

export const runtime = "nodejs";
const stop = (req: Request) => {
  const id = readToken(new URL(req.url).searchParams.get("t"), "stop");
  if (!id) throw new WatchProblem("This link isn't right. Copy it again from the email.", 401);
  return id;
};
/** One click in an email app. */
export const POST = (req: Request) => answer(async () => { await removeEmail(stop(req)); return ok({ stopped: true }); });
/** The link itself opens a page with a button, because email scanners open links too. */
export const GET = (req: Request) => answer(async () => { stop(req); return Response.redirect(new URL(`/watch?stop#${new URL(req.url).searchParams.get("t")}`, req.url), 302); });
