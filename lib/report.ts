/** The shape of a finished check and how it is copied out. Safe to load in the browser: no network or parser code. */
import type { CrawlerResult } from "./crawlers";

export const VERDICT_VERSION = "plain-verdict-v2";
export type VerdictStatus = "blocked" | "fix" | "good" | "unknown";
export interface VerdictFix { id: string; title: string; detail: string; pages: string[]; change?: string; askIfDeliberate?: true }
export interface VerdictTip { id: string; text: string }
export interface VerdictQuestion { id: "reach" | "read" | "clear" | "mention"; question: string; status: VerdictStatus; label: string; answer: string }
/** What the server did when the same page was asked for under a crawler's name. "unclear" covers slow, failed and inconsistent answers. */
export type ServerAnswer = "served" | "refused" | "challenged" | "unclear";
export interface ServerAccess { url: string; names: { token: string; label: string; answer: ServerAnswer; status: number | null }[] }
export const refusedByServer = (server?: ServerAccess | null) => (server?.names ?? []).filter(n => n.answer === "refused" || n.answer === "challenged");
export interface Verdict {
  /** Missing on older results, and when the site didn't answer steadily enough to test. */
  server?: ServerAccess;
  version: string; status: VerdictStatus; headline: string; summary: string;
  questions: VerdictQuestion[]; crawlers: CrawlerResult[]; fixes: VerdictFix[]; tips: VerdictTip[];
  working: string[]; pagesRead: string[]; pagesFailed: { url: string; reason: string }[];
}
/** What the report page downloads. The full evidence stays available from the API. */
export interface Report { domain: string; url: string; crawledAt: string; pagesCrawled: number; verdict: Verdict }

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export const count = (n: number, one: string, many = one + "s") => `${WORDS[n] ?? n} ${n === 1 ? one : many}`;

/** Plain text to paste into Claude, Cursor or a ticket. Holds our own wording and page addresses, never text taken from the site. */
export function fixesAsText(report: Report): string {
  const { verdict } = report;
  return [`LLMScore found ${count(verdict.fixes.length, "thing").toLowerCase()} to fix on ${report.domain}.`,
    "Before changing anything, confirm each one in the site's code. If a block looks deliberate, ask first.", "",
    ...verdict.fixes.flatMap((fix, i) => [`${i + 1}. ${fix.title}`, `   ${fix.detail}`,
      ...(fix.pages.length ? ["   Pages:", ...fix.pages.slice(0, 20).map(p => `   - ${new URL(p).href}`)] : []),
      ...(fix.change ? ["   Change:", ...fix.change.split("\n").map(l => `   ${l}`)] : []), ""]),
    `Check again: https://llmscore.io/report/${encodeURIComponent(report.domain)}`].join("\n");
}
