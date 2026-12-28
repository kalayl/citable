import { confirmEmail, emailOf, WatchProblem } from "@/lib/watch";
import { answer, ok, slowDown, watchId } from "@/lib/watch-api";
import { idOf, makeToken } from "@/lib/watch-token";

export const runtime = "nodejs";
export const POST = (req: Request) => answer(async () => {
  await slowDown(req, "watch-edit", 20);
  // The link is signed for one address, so it stops working if the address is changed or removed.
  const claimed = idOf(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? ""), email = claimed ? await emailOf(claimed) : null;
  if (!email) throw new WatchProblem("This link no longer works. Add your email again to get a new one.", 404);
  const id = watchId(req, `confirm:${email}`);
  if (!await confirmEmail(id, email)) throw new WatchProblem("This link no longer works. Add your email again to get a new one.", 404);
  return ok({ token: makeToken(id, "open") });
});
