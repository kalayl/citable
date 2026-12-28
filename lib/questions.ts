/** Puts a list of customer questions to one site or two, and says who has the answer in text a crawler can read. */
import { AiUnavailable } from "./ai";
import { answerFrom, choosePages, cutPages, keyWords, type Answer, type Piece } from "./answers";
import { normalizeUrl } from "./audit";
import { tameHtml } from "./html-guard";
import { pinnedFetch } from "./http";
import { MAX_QUESTIONS, RANK, type Level, type QuestionsResult, type Reply, type Row, type Side } from "./questions-report";
import { judge, pickPages, type Judgement } from "./questions-judge";
import { mapSite, StayOut, type SiteMap } from "./site-reading";
import type { PageData } from "./types";

const MAX_PAGES = 32, AT_ONCE = 6, READING_MS = 40_000;
export class QuestionsProblem extends Error {}
export type ReadSite = (baseUrl: string, questions: string[], pick: Pick) => Promise<{ pages: PageData[]; found: number }>;
export type Pick = (found: string[], questions: string[]) => Promise<string[][]>;
export interface Tools { read: ReadSite; pick: Pick; judge: (items: { question: string; passages: Answer["passages"] }[]) => Promise<Judgement[]> }

/** The best few pages for each question in turn, so one question can't use up the whole allowance. */
export function pagesFor(found: string[], questions: string[], max: number, picks: string[][] = []): string[] {
  const lists = questions.map((q, i) => [...new Set([...(picks[i] ?? []), ...choosePages(found, q, 6)])]), chosen = new Set<string>();
  for (let i = 0; i < 6; i++) for (const list of lists) if (list[i] && chosen.size < max) chosen.add(list[i]);
  return [...chosen];
}
/** Without the AI model the check still works, by matching words. */
const quietly = <T,>(instead: T) => (error: unknown): T => { if (!(error instanceof AiUnavailable)) console.error("[questions] AI step failed:", error instanceof Error ? error.name : "unknown"); return instead; };
export const readSite: ReadSite = async (baseUrl, questions, pick) => {
  const site: SiteMap = await mapSite(baseUrl), pages: PageData[] = site.home ? [site.home] : [], stop = Date.now() + READING_MS;
  const picks = site.found.length >= MAX_PAGES ? await pick(site.found, questions).catch(quietly([])) : [];
  const chosen = pagesFor(site.found, questions, MAX_PAGES - 1, picks);
  for (let i = 0; i < chosen.length && Date.now() < stop; i += AT_ONCE) {
    const read = await Promise.all(chosen.slice(i, i + AT_ONCE).map(url => pinnedFetch(url).catch(() => null)));
    for (const r of read) if (r?.status === 200 && r.text && !pages.some(p => p.url === r.finalUrl)) pages.push({ url: r.finalUrl, status: 200, html: tameHtml(r.text) });
  }
  return { pages, found: site.found.length + (site.home ? 1 : 0) };
};

const short = (text: string) => text.length > 640 ? `${text.slice(0, 640).replace(/\s+\S*$/, "")}…` : text;
function reply(answer: Answer, judged: Judgement | null): Reply {
  const best = answer.passages[judged?.best ?? 0], level: Level = !best ? "no" : judged ? judged.level : answer.cover < 0.5 ? "no" : answer.cover === 1 ? "yes" : "part";
  const lacks = level === "yes" ? "" : judged ? judged.lacks : best ? `Doesn't mention: ${best.missing.join(", ")}` : "";
  return { level, url: best?.url ?? null, heading: best?.heading ?? null, text: best ? short(best.text) : null, lacks };
}
const TOOLS: Tools = { read: readSite, pick: pickPages, judge };
export async function askSites(input: { you: string; them?: string; questions: string[] }, tools: Tools = TOOLS): Promise<QuestionsResult> {
  const questions = [...new Set(input.questions.map(q => q.replace(/\s+/g, " ").trim()).filter(Boolean))];
  if (!questions.length) throw new QuestionsProblem("Add at least one question.");
  if (questions.length > MAX_QUESTIONS) throw new QuestionsProblem(`That's ${questions.length} questions. Ask up to ${MAX_QUESTIONS} at a time.`);
  const vague = questions.find(q => q.length > 300 || !keyWords(q).length);
  if (vague) throw new QuestionsProblem(vague.length > 300 ? "One question is too long. Keep each under 300 characters." : `“${vague}” has only common words. Add what it's about, such as a product or a place.`);
  const you = normalizeUrl(input.you), them = input.them ? normalizeUrl(input.them) : null;
  if (!you || (input.them && !them)) throw new QuestionsProblem(`${!you ? "Your address" : "The rival's address"} isn't a public web address. Use one like example.com.`);
  if (them && them.domain.replace(/^www\./, "") === you.domain.replace(/^www\./, "")) throw new QuestionsProblem("Both addresses are the same site.");

  const open = async (site: { baseUrl: string; domain: string }): Promise<Side & { pieces: Piece[] }> => {
    const got = await tools.read(site.baseUrl, questions, tools.pick).catch(error => { if (error instanceof StayOut) throw new QuestionsProblem(`${site.domain} asks LLMScoreBot to stay out, so we can't read it.`); throw error; });
    if (!got.pages.length) throw new QuestionsProblem(`We couldn't read any pages on ${site.domain}. Check the site first to find out why.`);
    return { domain: site.domain, pagesRead: got.pages.length, pagesFound: Math.max(got.found, got.pages.length), pieces: cutPages(got.pages) };
  };
  const [mine, theirs] = await Promise.all([open(you), them ? open(them) : null]);
  const found = (side: { pieces: Piece[] }) => questions.map(q => answerFrom(side.pieces, q));
  const mineFound = found(mine), theirsFound = theirs ? found(theirs) : null;
  const judged = await Promise.all([mineFound, theirsFound].map(side => side && tools.judge(side.map((a, i) => ({ question: questions[i], passages: a.passages }))))).catch(quietly([null, null]));
  const rows: Row[] = questions.map((question, i) => {
    const a = reply(mineFound[i], judged[0]?.[i] ?? null), b = theirsFound ? reply(theirsFound[i], judged[1]?.[i] ?? null) : null;
    const gap = b ? RANK[a.level] - RANK[b.level] : 0;
    return { question, you: a, them: b, group: gap < 0 ? "behind" : a.level === "no" ? "nobody" : b && gap > 0 ? "ahead" : "level" };
  });
  const yes = (side: "you" | "them") => rows.filter(r => r[side]?.level === "yes").length, n = rows.length, of = `of ${n} question${n === 1 ? "" : "s"}`;
  const headline = theirs ? `You cover ${yes("you")} ${of}. ${theirs.domain} covers ${yes("them")}.` : `Your site covers ${yes("you")} ${of}`;
  const side = ({ domain, pagesRead, pagesFound }: Side): Side => ({ domain, pagesRead, pagesFound });
  return { you: side(mine), them: theirs && side(theirs), rows, headline, judgedBy: judged[0] ? "ai" : "words" };
}
