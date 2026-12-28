/** The shape of a question comparison and how it is copied out. Safe to load in the browser. */
export const MAX_QUESTIONS = 20;
/** yes: one passage answers the question. part: it gives some of the answer. no: nothing does. */
export type Level = "yes" | "part" | "no";
export interface Reply { level: Level; url: string | null; heading: string | null; text: string | null; /** What is missing, in a few words. */ lacks: string }
export interface Row { question: string; you: Reply; them: Reply | null; group: "behind" | "nobody" | "level" | "ahead" }
export interface Side { domain: string; pagesRead: number; pagesFound: number }
export interface QuestionsResult { you: Side; them: Side | null; rows: Row[]; headline: string; /** words: the AI model wasn't available, so this only matched words. */ judgedBy: "ai" | "words" }
export const RANK: Record<Level, number> = { no: 0, part: 1, yes: 2 };

export const tidy = (text: string) => { const t = text.trim().replace(/[.;,\s]+$/, ""); return t ? `${t[0].toUpperCase()}${t.slice(1)}.` : ""; };
/** To paste into Claude, a brief or a ticket. Our own wording, the person's questions and page addresses, never passages from either site. */
export function gapsAsText(r: QuestionsResult): string {
  const gaps = r.rows.filter(row => row.you.level !== "yes");
  return [`These customer questions aren't fully covered on ${r.you.domain}. For each one, write a short passage that answers it directly, under a heading close to the question. Use only facts the business has confirmed.`, "",
    ...gaps.flatMap((g, i) => [`${i + 1}. ${g.question}`, ...(g.you.level === "part" ? [`   Closest page: ${g.you.url}. It isn't enough yet.${g.you.lacks ? ` ${tidy(g.you.lacks)}` : ""}`] : ["   Nothing close on the pages we read."]), ...(g.them && RANK[g.them.level] > RANK[g.you.level] ? [`   ${r.them!.domain} covers it at ${g.them.url}.`] : [])])].join("\n");
}
