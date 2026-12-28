/** The GitHub key lives only in the person's own encrypted sign-in cookie, for an hour, and only server code can open it. */
import { getToken } from "next-auth/jwt";
import { GitHubProblem } from "./github";
export const PASS_MS = 3600_000;
export const canWrite = (scope: string) => scope.split(/[\s,]+/).some(s => s === "repo" || s === "public_repo");
export async function githubPass(req: Request): Promise<string> {
  const held = await getToken({ req, secret: process.env.AUTH_SECRET, secureCookie: new URL(req.url).protocol === "https:" }).catch(() => null);
  if (!held?.githubAccessToken || !canWrite(String(held.githubScope ?? "")) || Date.now() - Number(held.githubAt ?? 0) > PASS_MS) throw new GitHubProblem("Connect GitHub first.", 401);
  return String(held.githubAccessToken);
}
/** A signed-in browser sends its cookie by itself, so a change must also come from our own page. */
export function fromOurPage(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host)) throw new GitHubProblem("Open this from LLMScore.", 403);
}
