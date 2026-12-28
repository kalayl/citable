/**
 * Does the server treat AI crawlers' names differently? robots.txt only asks; a firewall decides.
 * We request the same page with and without each name, always saying who we are. A refusal only counts when it
 * happens twice and the unnamed request works both before and after.
 */
import { accessTestAgent, pinnedRequest, type PinnedResponse } from "./http";
import { CRAWLERS, parseRobots, pathAllowed, rulesFor } from "./crawlers";
import { FetchFault } from "./audit-failure";
import type { ServerAnswer, ServerAccess } from "./report";

/** Google and Bing are left out: many sites ban any visitor that uses their names from an unknown address. */
export const NAMES_TESTED = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "ChatGPT-User", "Claude-User", "Perplexity-User"];
type Ask = (url: string, userAgent?: string) => Promise<PinnedResponse>;
const ask: Ask = (url, userAgent) => pinnedRequest(url, { userAgent, timeoutMs: 5000, maxBytes: 64_000, truncate: true });

export function readAnswer(res: Pick<PinnedResponse, "status" | "headers" | "text">): ServerAnswer {
  const { status, headers } = res;
  if (headers["cf-mitigated"] === "challenge" || headers["x-vercel-mitigated"] === "challenge" || /^(challenge|captcha)$/.test(headers["x-amzn-waf-action"] ?? "") ||
    (status >= 400 && /\/cdn-cgi\/challenge-platform\/|captcha-delivery\.com|px-captcha|_Incapsula_Resource/.test(res.text))) return "challenged";
  if (status >= 200 && status < 300) return "served";
  if ([401, 402, 403, 406, 451].includes(status)) return "refused";
  return "unclear";
}
const turnedAway = (a: ServerAnswer) => a === "refused" || a === "challenged";

export async function testServerAccess(url: string, robots: string | null, request: Ask = ask): Promise<ServerAccess | null> {
  const answer = async (agent?: string): Promise<{ answer: ServerAnswer; status: number | null }> => {
    try { const res = await request(url, agent); return { answer: readAnswer(res), status: res.status }; }
    catch (error) { if (error instanceof FetchFault) return { answer: "unclear", status: null }; throw error; }
  };
  const path = new URL(url).pathname + new URL(url).search, groups = robots === null ? [] : parseRobots(robots);
  // A site that asks a crawler to stay out has already answered, so its name isn't used there.
  const names = NAMES_TESTED.filter(name => pathAllowed(rulesFor(groups, name), path));
  if (!names.length || (await answer()).answer !== "served") return null;
  const first = await Promise.all(names.map(name => answer(accessTestAgent(name))));
  const doubtful = names.filter((_, i) => turnedAway(first[i].answer));
  const confirmed = new Map<string, boolean>();
  if (doubtful.length) {
    const again = await Promise.all(doubtful.map(name => answer(accessTestAgent(name))));
    const control = (await answer()).answer === "served";
    doubtful.forEach((name, i) => confirmed.set(name, control && turnedAway(again[i].answer)));
  }
  return { url, names: names.map((token, i) => ({ token, label: CRAWLERS.find(c => c.token === token)!.label, status: first[i].status,
    answer: turnedAway(first[i].answer) && !confirmed.get(token) ? "unclear" : first[i].answer })) };
}
