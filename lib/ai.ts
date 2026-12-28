/**
 * The only way LLMScore talks to an AI service. Every call is paid for from a small allowance that is checked first,
 * and Vercel holds a second, separate monthly limit behind it.
 */
import { query } from "./store";

export type Feature = "questions" | "mentions";
/** US dollars. Together they stay under the free monthly allowance on Vercel's AI Gateway. The project's own limit there is $25. */
export const LIMITS: Record<Feature, { day: number; month: number }> = { questions: { day: 0.5, month: 1.6 }, mentions: { day: 0.8, month: 3 } };
/** Per million tokens, and per web search, from Vercel's price list in December 2026. */
export const MODELS = {
  "openai/gpt-5.4-nano": { in: 0.2, out: 1.25, search: 0 },
  "openai/gpt-5-mini": { in: 0.25, out: 2, search: 0.014 },
  "perplexity/sonar": { in: 0.25, out: 2.5, search: 0.0025 },
} as const;
export type Model = keyof typeof MODELS;
/** limit: today's or this month's allowance is used up. off: no access here. failed: it didn't answer properly. */
export class AiUnavailable extends Error { constructor(public reason: "limit" | "off" | "failed") { super(reason); } }

export const priceOf = (model: Model, tokensIn: number, tokensOut: number, searches = 0) => (tokensIn * MODELS[model].in + tokensOut * MODELS[model].out) / 1e6 + searches * MODELS[model].search;
/** Takes the money before the call, so several calls at once can't slip past the limit together. */
export async function reserve(feature: Feature, usd: number): Promise<boolean> {
  const { day, month } = LIMITS[feature];
  return (await query(`INSERT INTO ai_spend AS s (day, feature, usd, calls) SELECT current_date, $1, $2::numeric, 1
    WHERE (SELECT coalesce(sum(usd), 0) FROM ai_spend WHERE feature = $1 AND day = current_date) + $2::numeric <= $3::numeric
      AND (SELECT coalesce(sum(usd), 0) FROM ai_spend WHERE feature = $1 AND day >= date_trunc('month', current_date)) + $2::numeric <= $4::numeric
    ON CONFLICT (day, feature) DO UPDATE SET usd = s.usd + excluded.usd, calls = s.calls + 1 RETURNING day`, [feature, usd, day, month])).length > 0;
}
const settle = (feature: Feature, difference: number) => query("UPDATE ai_spend SET usd = greatest(0, usd + $2::numeric) WHERE feature = $1 AND day = (SELECT max(day) FROM ai_spend WHERE feature = $1)", [feature, difference]).catch(() => { console.error("[ai] spend not settled"); });

/** Vercel gives each request a short-lived pass for this project, so there is no key to keep. */
function pass(): string | null {
  const context = (globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.();
  return context?.headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN ?? process.env.AI_GATEWAY_API_KEY ?? null;
}
/** What Vercel says a call cost, wherever that kind of answer puts it. */
function costOf(body: any): number | null {
  const cost = Number(body?.usage?.cost ?? body?.provider_metadata?.gateway?.cost ?? body?.choices?.[0]?.message?.provider_metadata?.gateway?.cost ?? NaN);
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}
/** Pays first, then sends. Gives back the difference once the real cost is known. */
async function send(feature: Feature, guess: number, path: string, body: object, timeout: number, spent: (answer: any) => number): Promise<any> {
  const token = pass();
  if (!token) throw new AiUnavailable("off");
  if (!await reserve(feature, guess).catch(() => { throw new AiUnavailable("off"); })) throw new AiUnavailable("limit");
  let res: Response;
  try { res = await fetch(`https://ai-gateway.vercel.sh/v1/${path}`, { method: "POST", signal: AbortSignal.timeout(timeout), headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); }
  catch (error) { console.error("[ai] no answer:", error instanceof Error ? error.name : "unknown"); throw new AiUnavailable("failed"); }
  const answer = await res.json().catch(() => null);
  if (!res.ok) {
    await settle(feature, -guess);
    console.error(`[ai] refused: ${res.status} ${String(answer?.error?.type ?? answer?.error?.code ?? "").replace(/[^\w-]/g, "").slice(0, 60)}`);
    throw new AiUnavailable([401, 402, 403].includes(res.status) ? "off" : "failed");
  }
  await settle(feature, (costOf(answer) ?? spent(answer)) - guess);
  return answer;
}

export interface Ask { feature: Feature; model: Model; system: string; user: string; name: string; schema: object; maxOut: number }
export type AskModel = <T>(ask: Ask) => Promise<T>;
export const askModel: AskModel = async <T>(ask: Ask): Promise<T> => {
  const body = await send(ask.feature, priceOf(ask.model, (ask.system.length + ask.user.length) / 3 + 400, ask.maxOut), "chat/completions",
    { model: ask.model, max_completion_tokens: ask.maxOut, reasoning_effort: "low", messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.user }], response_format: { type: "json_schema", json_schema: { name: ask.name, strict: true, schema: ask.schema } } },
    40_000, a => priceOf(ask.model, a?.usage?.prompt_tokens ?? 0, a?.usage?.completion_tokens ?? ask.maxOut));
  try { return JSON.parse(body.choices[0].message.content) as T; } catch { console.error(`[ai] unreadable answer: ${body?.choices?.[0]?.finish_reason}`); throw new AiUnavailable("failed"); }
};

export type Engine = "chatgpt" | "perplexity";
export type AskWeb = (engine: Engine, question: string) => Promise<string>;
/** Puts a question to an AI model that searches the web, just as someone would type it. Returns its answer, with the addresses it used in the text. */
export const askWeb: AskWeb = async (engine, question) => {
  if (engine === "chatgpt") {
    const model = "openai/gpt-5-mini", body = await send("mentions", 0.045, "responses", { model, input: question, tools: [{ type: "web_search", search_context_size: "low" }], tool_choice: "required", max_output_tokens: 3000, reasoning: { effort: "low" } }, 75_000,
      a => priceOf(model, a?.usage?.input_tokens ?? 0, a?.usage?.output_tokens ?? 3000, 2));
    const parts = (body.output ?? []).filter((o: any) => o.type === "message").flatMap((o: any) => o.content ?? []);
    const text = parts.map((p: any) => p.text ?? "").join("\n"), cited = parts.flatMap((p: any) => p.annotations ?? []).map((a: any) => a.url).filter((u: unknown) => typeof u === "string" && !text.includes(u as string));
    if (!text.trim()) throw new AiUnavailable("failed");
    return [text, ...cited].join("\n");
  }
  const model = "perplexity/sonar", body = await send("mentions", 0.01, "chat/completions", { model, max_tokens: 900, messages: [{ role: "user", content: `${question}\n\nAt the end, list the web address of each page you used.` }] }, 45_000,
    a => priceOf(model, a?.usage?.prompt_tokens ?? 0, a?.usage?.completion_tokens ?? 900, 1));
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new AiUnavailable("failed");
  return text;
};
