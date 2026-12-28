import { getCachedAudit, normalizeUrl, runAudit } from "./audit";
import { AuditFailure } from "./audit-failure";
import { failureCopy } from "./failure-copy";
import { GitHubProblem, caller, openRepo } from "./github";
import { makePlan, type Plan } from "./repair-plan";
import { pinnedFetch } from "./http";
import type { Report } from "./report";
import { robotsTextOf, toReport } from "./verdict";
import { answer } from "./watch-api";
import { WatchProblem } from "./watch";

export async function readSiteFor(address: unknown): Promise<{ report: Report; robots: string | null }> {
  const site = normalizeUrl(String(address ?? ""));
  if (!site) throw new WatchProblem("That isn't a public web address. Use one like example.com.");
  try {
    const cached = await getCachedAudit(site.domain), result = cached?.verdict ? cached : await runAudit(String(address));
    const robots = await pinnedFetch(`${new URL(result.verdict!.pagesRead[0] ?? result.url).origin}/robots.txt`).catch(() => null);
    return { report: toReport(result), robots: robotsTextOf(robots) };
  } catch (error) { if (error instanceof AuditFailure) throw new WatchProblem(failureCopy({ failure: error.failure }, 502, site.domain).title + ".", 502); throw error; }
}
export async function planFor(token: string, address: unknown, repo: unknown): Promise<{ report: Report; plan: Plan; call: ReturnType<typeof caller>; from: { branch: string; sha: string } }> {
  const call = caller(token), [site, opened] = await Promise.all([readSiteFor(address), openRepo(call, String(repo ?? ""))]);
  return { report: site.report, plan: await makePlan(site.report, site.robots, opened.files), call, from: opened };
}
export const answerRepair = (work: () => Promise<Response>) => answer(() => work().catch(error => { throw error instanceof GitHubProblem ? new WatchProblem(error.message, error.status) : error; }));
