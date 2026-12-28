/**
 * Finds the passages on a site that best answer a question, using only text a crawler can read.
 * It matches words, not meaning, and says so. An assistant can judge the meaning once it has the passages.
 */
import { titleValues } from "./auditors/brand-identity";
import { pageBlocks } from "./page-reading";
import type { PageData } from "./types";

const COMMON = new Set("a about all am an and any are as at be been but by can could did do does for from get give had has have how i if in into is it its many me more most much my no not of on or our should so some tell than that the their them then there these they this to us was we what when where which who why will with would you your".split(" "));
/** Takes off common endings, so "deliveries", "delivered" and "delivery" meet. */
function root(word: string): string {
  const w = word.replace(/['’]s?$/, "");
  if (w.length <= 3) return w;
  return w.replace(/(?:ies|ied|y)$/, "i").replace(/(?:ing|ers?|ed|es|e|s)$/, m => w.length - m.length >= 3 ? "" : m).replace(/(.)\1$/, "$1");
}
/** Different words people use for the same thing. A question about "shipping" should find a page about "delivery". */
const SAME: Map<string, string> = new Map([["cost", "price", "pricing", "prices", "fee", "charge", "rate", "tariff", "expensive", "cheap"], ["delivery", "shipping", "ship", "postage", "dispatch"], ["return", "refund", "exchange"], ["buy", "purchase", "order"],
  ["job", "career", "vacancy", "hiring", "recruitment"], ["phone", "telephone", "call"], ["cancel", "cancellation"], ["guarantee", "warranty"], ["book", "booking", "reservation", "reserve"], ["area", "region", "location"], ["fix", "repair", "mend"], ["safe", "safety", "secure", "security"]]
  .flatMap(group => group.map(word => [root(word), root(group[0])] as const)));
const meaning = (word: string) => { const r = root(word); return SAME.get(r) ?? r; };
/** An amount of money answers "how much", even when the page never says "price". */
const MONEY = /[£$€]\s?\d|\d\s?(?:€|(?:gbp|usd|eur|pounds?|dollars?|euros?)\b)/i;
export const words = (text: string) => (text.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? []);
export const keyWords = (question: string) => { const all = [...new Map(words(question).filter(w => !COMMON.has(w)).map(w => [meaning(w), w])).entries()]; return all.map(([key, word]) => ({ key, word })); };

/** The pages worth opening first: those whose address shares words with the question, rare ones above all, then a spread of the rest. */
export function choosePages(urls: string[], question: string, max: number): string[] {
  const keys = new Set(keyWords(question).map(k => k.key));
  const shared = urls.map((url, i) => { try { return { url, i, has: new Set(words(decodeURIComponent(new URL(url).pathname).replace(/[-_/.]+/g, " ")).map(meaning).filter(w => keys.has(w))) }; } catch { return null; } }).filter(u => !!u);
  // On a farming site "farm" is in half the addresses and says little. "hedge" is in a few and says a lot.
  const uses = new Map([...keys].map(key => [key, shared.filter(u => u.has.has(key)).length]));
  const ranked = shared.map(({ url, i, has }) => ({ url, i, score: [...has].reduce((sum, key) => sum + Math.log(1 + shared.length / uses.get(key)!), 0) }));
  const matching = ranked.filter(u => u.score > 0).sort((a, b) => b.score - a.score || a.url.length - b.url.length || a.i - b.i), rest = ranked.filter(u => u.score === 0);
  const spread = rest.filter((_, i) => i % Math.max(1, Math.floor(rest.length / max)) === 0);
  return [...matching, ...spread].slice(0, max).map(u => u.url);
}

export interface Passage { url: string; pageTitle: string | null; heading: string | null; text: string; found: string[]; missing: string[]; titleShares: string[]; /** How far down the page's own text it starts, from 0 to 1. */ depth: number }
export interface Answer { words: string[]; passages: Passage[]; pagesRead: string[]; /** Share of the question's words in the best passage. */ cover: number }
const PASSAGE_WORDS = 110;

export interface Piece { url: string; title: string | null; heading: string | null; text: string; roots: string[]; depth: number }
/** Cuts pages into passages once, so many questions can be put to them. */
export function cutPages(pages: PageData[]): Piece[] {
  const pieces: Piece[] = [];
  for (const page of pages) {
    const title = titleValues(page.html).find(Boolean)?.trim().slice(0, 200) ?? null;
    const blocks = pageBlocks(page.html).filter(b => !b.furniture), total = Math.max(1, blocks.reduce((n, b) => n + b.text.length, 0));
    let heading: string | null = null, held: string[] = [], size = 0, seen = 0, start = 0;
    const flush = () => { if (held.length) { const text = held.join(" "); pieces.push({ url: page.url, title, heading, text, roots: [...words(`${heading ?? ""} ${text}`).map(meaning), ...(MONEY.test(text) ? ["cost"] : [])], depth: start / total }); } held = []; size = 0; };
    for (const block of blocks) {
      if (block.heading) { flush(); heading = block.text.slice(0, 200); start = seen; }
      else { if (!held.length) start = seen; held.push(block.text); size += words(block.text).length; if (size >= PASSAGE_WORDS) flush(); }
      seen += block.text.length;
    }
    flush();
  }
  return pieces;
}
export const findAnswer = (pages: PageData[], question: string): Answer => ({ ...answerFrom(cutPages(pages), question), pagesRead: pages.map(p => p.url) });
export function answerFrom(pieces: Piece[], question: string): Answer {
  const keys = keyWords(question).slice(0, 20);
  // BM25, the usual way to rank text by shared words: rare words count for more, and long passages for less.
  const average = pieces.reduce((n, p) => n + p.roots.length, 0) / Math.max(1, pieces.length) || 1;
  const holds = new Map(keys.map(k => [k.key, pieces.filter(p => p.roots.includes(k.key)).length]));
  const ranked = pieces.map(p => {
    const counts = new Map<string, number>(); for (const r of p.roots) counts.set(r, (counts.get(r) ?? 0) + 1);
    const score = keys.reduce((sum, { key }) => { const n = counts.get(key) ?? 0, df = holds.get(key)!; return n ? sum + Math.log(1 + (pieces.length - df + 0.5) / (df + 0.5)) * (n * 2.2) / (n + 1.2 * (0.25 + 0.75 * p.roots.length / average)) : sum; }, 0);
    const found = keys.filter(k => counts.has(k.key));
    return { p, found, score: score * (0.5 + found.length / Math.max(1, keys.length)) };
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score);
  const passages = ranked.slice(0, 3).map(({ p, found }) => {
    const inTitle = new Set(words(p.title ?? "").map(meaning));
    return { url: p.url, pageTitle: p.title, heading: p.heading, text: p.text.length > 900 ? `${p.text.slice(0, 900)}…` : p.text, found: found.map(k => k.word),
      missing: keys.filter(k => !found.includes(k)).map(k => k.word), titleShares: keys.filter(k => inTitle.has(k.key)).map(k => k.word), depth: Math.round(p.depth * 100) / 100 };
  });
  return { words: keys.map(k => k.word), passages, pagesRead: [], cover: keys.length ? (passages[0]?.found.length ?? 0) / keys.length : 0 };
}
