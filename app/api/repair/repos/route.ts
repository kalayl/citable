import { caller, listRepos } from "@/lib/github";
import { githubPass } from "@/lib/github-pass";
import { answerRepair } from "@/lib/repair-api";
import { ok } from "@/lib/watch-api";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export const GET = (req: Request) => answerRepair(async () => ok({ repos: await listRepos(caller(await githubPass(req)), new URL(req.url).searchParams.get("site") ?? "-") }));
