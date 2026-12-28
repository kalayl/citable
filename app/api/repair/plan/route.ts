import { fromOurPage, githubPass } from "@/lib/github-pass";
import { difference } from "@/lib/repair-plan";
import { answerRepair, planFor } from "@/lib/repair-api";
import { body, ok, slowDown } from "@/lib/watch-api";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 90;
/** Shows the change without making it. */
export const POST = (req: Request) => answerRepair(async () => {
  fromOurPage(req); const token = await githubPass(req), { site, repo } = await body(req);
  await slowDown(req, "repair", 12);
  const { plan } = await planFor(token, site, repo);
  return ok({ changes: plan.changes.map(c => ({ path: c.path, title: c.title, why: c.why, ask: c.ask, lines: difference(c.before, c.after) })), left: plan.left });
});
