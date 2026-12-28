/** The few things LLMScore does on GitHub, with a key the person lent us for an hour: read files, add a branch, open a pull request. It never merges. */
import type { Files } from "./repair-plan";

export class GitHubProblem extends Error { constructor(message: string, public status = 502) { super(message); } }
export const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export type Call = <T = any>(path: string, init?: { method?: string; body?: object }) => Promise<{ status: number; data: T }>;
export const caller = (token: string, get: typeof fetch = fetch): Call => async (path, init) => {
  const res = await get(`https://api.github.com${path}`, { method: init?.method ?? "GET", signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "LLMScore", ...(init?.body ? { "Content-Type": "application/json" } : {}) }, ...(init?.body ? { body: JSON.stringify(init.body) } : {}) }).catch(() => { throw new GitHubProblem("GitHub didn't answer. Try again in a minute."); });
  if (res.status === 401) throw new GitHubProblem("Your GitHub connection has ended. Connect again.", 401);
  if (res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0" && res.status === 403) throw new GitHubProblem("GitHub is asking us to slow down. Try again in a few minutes.", 429);
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const file = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export interface RepoChoice { name: string; private: boolean; /** Its homepage is the site being fixed. */ likely: boolean }
export async function listRepos(call: Call, domain: string): Promise<RepoChoice[]> {
  const { status, data } = await call<any[]>("/user/repos?sort=pushed&per_page=100&affiliation=owner,collaborator,organization_member");
  if (status !== 200 || !Array.isArray(data)) throw new GitHubProblem("We couldn't read your list of repositories.");
  const bare = domain.replace(/^www\./, "");
  return data.filter(r => r.permissions?.push && !r.archived).map(r => ({ name: String(r.full_name), private: !!r.private, likely: String(r.homepage ?? "").toLowerCase().includes(bare) })).sort((a, b) => Number(b.likely) - Number(a.likely));
}
export async function openRepo(call: Call, repo: string): Promise<{ branch: string; sha: string; files: Files }> {
  if (!REPO.test(repo)) throw new GitHubProblem("Give the repository as owner/name.", 400);
  const info = await call(`/repos/${repo}`);
  if (info.status !== 200) throw new GitHubProblem("We can't open that repository. If it's private, connect with access to private ones.", 404);
  if (!info.data.permissions?.push) throw new GitHubProblem("You can't add branches to that repository.", 403);
  const branch = String(info.data.default_branch), ref = await call(`/repos/${repo}/git/ref/heads/${file(branch)}`), sha = ref.data?.object?.sha;
  if (!sha) throw new GitHubProblem("That repository has nothing in it yet.", 409);
  const tree = await call(`/repos/${repo}/git/trees/${sha}?recursive=1`);
  if (tree.status !== 200) throw new GitHubProblem("We couldn't read that repository's files.");
  const list = (tree.data.tree as any[]).filter(t => t.type === "blob" && t.size < 1_000_000).map(t => String(t.path));
  return { branch, sha, files: { list, read: async path => { const r = await call(`/repos/${repo}/contents/${file(path)}?ref=${sha}`); return r.status === 200 && r.data.encoding === "base64" ? Buffer.from(r.data.content, "base64").toString("utf8") : null; } } };
}
/** One commit on a new branch, then the pull request. The person's own branch is never touched. */
export async function propose(call: Call, repo: string, from: { branch: string; sha: string }, change: { branch: string; title: string; body: string; files: { path: string; content: string }[] }): Promise<string> {
  const must = async (path: string, body: object, method = "POST") => { const r = await call(path, { method, body }); if (r.status >= 300) throw new GitHubProblem(r.status === 403 || r.status === 404 ? "GitHub wouldn't let us add a branch there. An organisation may need to approve LLMScore first." : `GitHub didn't accept the change (${r.status}).`, r.status === 403 || r.status === 404 ? 403 : 502); return r.data; };
  const base = await call(`/repos/${repo}/git/commits/${from.sha}`);
  const tree = await must(`/repos/${repo}/git/trees`, { base_tree: base.data?.tree?.sha, tree: change.files.map(f => ({ path: f.path, mode: "100644", type: "blob", content: f.content })) });
  const commit = await must(`/repos/${repo}/git/commits`, { message: change.title, tree: tree.sha, parents: [from.sha] });
  await must(`/repos/${repo}/git/refs`, { ref: `refs/heads/${change.branch}`, sha: commit.sha });
  return String((await must(`/repos/${repo}/pulls`, { title: change.title, body: change.body, head: change.branch, base: from.branch })).html_url);
}
