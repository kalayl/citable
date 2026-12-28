import { openRobots } from "@/lib/repair";
import { difference } from "@/lib/repair-plan";
import { answerRepair, readSiteFor } from "@/lib/repair-api";
import { ok, slowDown } from "@/lib/watch-api";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 60;
/** What needs fixing, and the whole corrected robots.txt if that is one of them. No GitHub needed. */
export const GET = (req: Request) => answerRepair(async () => {
  await slowDown(req, "repair", 12);
  const { report, robots } = await readSiteFor(new URL(req.url).searchParams.get("site")), after = robots === null ? null : openRobots(robots, report.verdict.pagesRead);
  return ok({ domain: report.domain, headline: report.verdict.headline, fixes: report.verdict.fixes.map(f => ({ id: f.id, title: f.title })), robots: after ? { text: after, lines: difference(robots!, after) } : null });
});
