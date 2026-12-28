/** Asks AI models a watched site's questions once a week, and keeps track of who they name and which sites they use. */
import { AiUnavailable, askWeb, type AskWeb, type Engine } from "./ai";
import { query } from "./store";
import { WatchProblem } from "./watch-problem";
import { addressHash, newId } from "./watch-token";

export const ENGINES: { id: Engine; name: string }[] = [{ id: "chatgpt", name: "ChatGPT model" }, { id: "perplexity", name: "Perplexity" }];
export const MAX_ASKED = 5, MAX_RIVALS = 3;
const MAX_SITES = 2, KEEP_DAYS = 185, AT_ONCE = 5;
export interface Tracking { name: string; rivals: string[]; questions: string[] }
interface Saved extends Tracking { by: string }

const clean = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").trim();
export function readTracking(input: Record<string, unknown>): Tracking {
  const list = (value: unknown) => [...new Set((Array.isArray(value) ? value : []).map(clean).filter(Boolean))];
  const name = clean(input.name), rivals = list(input.rivals), questions = list(input.questions);
  if (name.length < 2 || name.length > 60) throw new WatchProblem("Add the name people call you, between 2 and 60 letters.");
  if (rivals.length > MAX_RIVALS || rivals.some(r => r.length < 2 || r.length > 60)) throw new WatchProblem(`Add up to ${MAX_RIVALS} rivals, by name.`);
  if (!questions.length || questions.length > MAX_ASKED || questions.some(q => q.length < 8 || q.length > 200)) throw new WatchProblem(`Add up to ${MAX_ASKED} questions, each under 200 letters.`);
  const own = questions.find(q => says(q, name));
  if (own) throw new WatchProblem(`“${own}” already has your name in it, so the answer would too. Ask what a customer would ask before they've heard of you.`);
  return { name, rivals, questions };
}

const flat = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** Whole words only, so "Regen" isn't found inside "regenerative". */
export function says(text: string, name: string): boolean {
  const wanted = flat(name).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return !!wanted && new RegExp(`(?<![\\p{L}\\p{N}])${wanted}(?![\\p{L}\\p{N}])`, "u").test(flat(text));
}
const ADDRESS = /https?:\/\/[^\s<>"'\]\)]{3,500}/g;
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
export const sourcesIn = (text: string) => [...new Set((text.match(ADDRESS) ?? []).flatMap(u => { try { return [bare(new URL(u).hostname)]; } catch { return []; } }))].slice(0, 25);
/** The answer without its links, cut around the first place the name appears. */
export function extract(text: string, name: string): string {
  const plain = text.replace(/\(?\[([^\]]{0,200})\]\(https?:[^)\s]{0,500}\)\)?/g, "").replace(ADDRESS, "").replace(/[*#`_]+/g, "").replace(/\s+/g, " ").replace(/ (?=[.,;:!?](\s|$))/g, "").trim();
  const at = Math.max(0, flat(plain).indexOf(flat(name))), from = at > 200 ? plain.lastIndexOf(". ", at - 60) + 2 : 0;
  const cut = plain.slice(from > 1 ? from : 0, (from > 1 ? from : 0) + 420);
  return `${from > 1 ? "…" : ""}${cut.length < plain.length - (from > 1 ? from : 0) ? `${cut.replace(/\s+\S*$/, "")}…` : cut}`;
}
export function readReply(text: string, domain: string, t: Tracking) {
  const sources = sourcesIn(text), own = bare(domain), words = text.replace(ADDRESS, " ");
  return { named: says(words, t.name) || flat(words).includes(own), linked: sources.some(s => s === own || s.endsWith(`.${own}`)), rivals: t.rivals.filter(r => says(words, r)), sources, extract: extract(text, t.name) };
}

/** Each question costs real money, so someone we can recognise has to ask, and for a couple of sites at most. */
export async function track(id: string, input: Record<string, unknown>, signedInAs: string | null): Promise<void> {
  const wanted = readTracking(input), [watch] = await query("SELECT email, email_confirmed_at FROM watches WHERE id = $1", [id]);
  if (!watch) throw new WatchProblem("We can't find that watched site.", 404);
  const person = watch.email_confirmed_at ? watch.email : signedInAs;
  if (!person) throw new WatchProblem("Sign in, or confirm an email address for alerts, then try again. Each question costs us money, so we need to know who's asking.", 403);
  const by = addressHash(person), [used] = await query("SELECT count(*) AS n FROM watches WHERE mentions->>'by' = $1 AND id <> $2", [by, id]);
  if (Number(used.n) >= MAX_SITES) throw new WatchProblem(`You can track AI mentions for ${MAX_SITES} sites at a time.`, 409);
  // New questions wait for the next weekly round if this week's have been asked.
  await query(`UPDATE watches SET mentions = $2::jsonb, ask_note = NULL, ask_at = CASE WHEN EXISTS (SELECT 1 FROM ai_answers WHERE watch_id = $1 AND day > current_date - 6) THEN coalesce(ask_at, now() + interval '7 days') ELSE now() END WHERE id = $1`, [id, JSON.stringify({ ...wanted, by })]);
}
export const stopTracking = (id: string) => query("WITH gone AS (DELETE FROM ai_answers WHERE watch_id = $1) UPDATE watches SET mentions = NULL, ask_at = NULL, ask_note = NULL WHERE id = $1", [id]);

/** Asks for one site that is due. The date moves on first, so a crash can't ask, and pay, twice. */
export async function askDue(ask: AskWeb = askWeb, only?: string): Promise<number> {
  const [watch] = await query(`UPDATE watches SET ask_at = now() + interval '7 days' WHERE id = (SELECT id FROM watches WHERE mentions IS NOT NULL AND ask_at <= now() ${only ? "AND id = $1" : ""} ORDER BY ask_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, domain, mentions`, only ? [only] : []);
  if (!watch) return 0;
  const t = watch.mentions as Saved, jobs = t.questions.flatMap(question => ENGINES.map(e => ({ question, engine: e.id })));
  let stopped: "limit" | "off" | null = null, kept = 0;
  for (let i = 0; i < jobs.length && stopped !== "limit"; i += AT_ONCE) await Promise.all(jobs.slice(i, i + AT_ONCE).map(async job => {
    try {
      const r = readReply(await ask(job.engine, job.question), watch.domain, t);
      await query("INSERT INTO ai_answers(id, watch_id, engine, question, named, linked, rivals, sources, extract) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)", [newId(), watch.id, job.engine, job.question, r.named, r.linked, JSON.stringify(r.rivals), JSON.stringify(r.sources), r.extract]);
      kept++;
    } catch (error) { if (error instanceof AiUnavailable) { if (error.reason !== "failed") stopped = error.reason; } else console.error("[mentions] not kept:", error instanceof Error ? error.name : "unknown"); }
  }));
  const note = kept ? null : stopped === "limit" ? "We've used this month's or today's allowance for AI questions. We'll try again tomorrow." : "The AI services didn't answer. We'll try again tomorrow.";
  await query(`UPDATE watches SET ask_note = $2${kept ? "" : ", ask_at = now() + interval '1 day'"} WHERE id = $1`, [watch.id, note]);
  await query("DELETE FROM ai_answers WHERE watch_id = $1 AND day < current_date - $2::integer", [watch.id, KEEP_DAYS]);
  return kept;
}

export interface Told { named: boolean; linked: boolean; extract: string; sources: string[] }
export interface Mentions extends Tracking {
  next: string | null; note: string | null; asked: string | null; answers: number; named: number;
  rows: { question: string; told: Partial<Record<Engine, Told>> }[]; rounds: { day: string; answers: number; named: number }[]; others: { name: string; named: number }[]; sites: { domain: string; answers: number; own: boolean }[];
}
export async function viewMentions(id: string, domain: string, saved: Saved | null, next: string | null, note: string | null): Promise<Mentions | null> {
  if (!saved) return null;
  const all = await query("SELECT to_char(day, 'YYYY-MM-DD') AS day, engine, question, named, linked, rivals, sources, extract FROM ai_answers WHERE watch_id = $1 ORDER BY day", [id]);
  const days = [...new Set(all.map(a => a.day as string))], asked = days.at(-1) ?? null, last = all.filter(a => a.day === asked), sites = new Map<string, number>(), own = bare(domain);
  for (const a of last) for (const s of a.sources as string[]) sites.set(s, (sites.get(s) ?? 0) + 1);
  const isOwn = (s: string) => s === own || s.endsWith(`.${own}`);
  return { name: saved.name, rivals: saved.rivals, questions: saved.questions, next, note, asked, answers: last.length, named: last.filter(a => a.named).length,
    rows: [...new Set([...saved.questions, ...last.map(a => a.question as string)])].filter(q => last.some(a => a.question === q)).map(question => ({ question, told: Object.fromEntries(last.filter(a => a.question === question).map(a => [a.engine, { named: a.named, linked: a.linked, extract: a.extract, sources: a.sources }])) })),
    rounds: days.slice(-26).map(day => { const of = all.filter(a => a.day === day); return { day, answers: of.length, named: of.filter(a => a.named).length }; }),
    others: saved.rivals.map(name => ({ name, named: last.filter(a => (a.rivals as string[]).includes(name)).length })), sites: [...sites].map(([d, n]) => ({ domain: d, answers: n, own: isOwn(d) })).sort((a, b) => b.answers - a.answers || Number(b.own) - Number(a.own)).slice(0, 8) };
}
