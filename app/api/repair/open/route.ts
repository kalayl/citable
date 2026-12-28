import { GitHubProblem, propose } from "@/lib/github";
import { fromOurPage, githubPass } from "@/lib/github-pass";
import { SITE_URL } from "@/lib/page-metadata";
import { answerRepair, planFor } from "@/lib/repair-api";
import { body, ok, slowDown } from "@/lib/watch-api";
import { newId } from "@/lib/watch-token";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 90;
/** Opens a pull request with the files the person ticked. The change is worked out again here, so nothing sent by the page ends up in a file. */
export const POST = (req: Request) => answerRepair(async () => {
  fromOurPage(req); const token = await githubPass(req), { site, repo, paths } = await body(req);
  await slowDown(req, "repair-open", 4);
  const { report, plan, call, from } = await planFor(token, site, repo), wanted = plan.changes.filter(c => Array.isArray(paths) && paths.includes(c.path));
  if (!wanted.length) throw new GitHubProblem("Tick at least one file.", 400);
  const url = await propose(call, String(repo), from, { branch: `llmscore/fix-ai-search-${newId().replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase()}`, title: wanted.length === 1 ? `Fix ${wanted[0].path} for AI search` : `Fix ${wanted.length} files for AI search`,
    body: [`LLMScore checked ${report.domain} and found that these files get in the way of AI search.`, "", ...wanted.flatMap(c => [`**\`${c.path}\`**`, `${c.title}. ${c.why}`, ""]), `Check the change before you merge it. Then check the live site again: ${SITE_URL}/report/${report.domain}`].join("\n"), files: wanted.map(c => ({ path: c.path, content: c.after })) });
  return ok({ url });
});
