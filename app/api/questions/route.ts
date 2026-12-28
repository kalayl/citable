import { askSites, QuestionsProblem } from "@/lib/questions";
import { answer, body, ok, slowDown } from "@/lib/watch-api";
import { WatchProblem } from "@/lib/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = (req: Request) => answer(async () => {
  await slowDown(req, "questions", 6);
  const { you, them, questions } = await body(req);
  if (typeof you !== "string" || !Array.isArray(questions)) throw new WatchProblem("Add your website and at least one question.");
  try { return ok(await askSites({ you: you.trim(), them: typeof them === "string" && them.trim() ? them.trim() : undefined, questions: questions.filter((q): q is string => typeof q === "string") })); }
  catch (error) { throw error instanceof QuestionsProblem ? new WatchProblem(error.message) : error; }
});
