/**
 * The only way LLMScore talks to an AI service. Every call is paid for from a small allowance that is checked first,
 * and Vercel holds a second, separate monthly limit behind it.
 */
import { query } from "./store";

export type Feature = "questions" | "mentions";
/** US dollars. The project's own limit at Vercel is $25 a month. */
export const LIMITS: Record<Feature, { day: number; month: number }> = { questions: { day: 1, month: 8 }, mentions: { day: 1.5, month: 12 } };
/** Per million tokens, and per web search, from Vercel's price list in December 2026. */
export const MODELS = {
  "openai/gpt-5.4-nano": { in: 0.2, out: 1.25, search: 0 },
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
export interface Ask { feature: Feature; model: Model; system: string; user: string; name: string; schema: object; maxOut: number }
export type AskModel = <T>(ask: Ask) => Promise<T>;
export const askModel: AskModel = async <T>(ask: Ask): Promise<T> => {
  const token = pass();
  if (!token) throw new AiUnavailable("off");
  const guess = priceOf(ask.model, (ask.system.length + ask.user.length) / 3 + 400, ask.maxOut);
  if (!await reserve(ask.feature, guess).catch(() => { throw new AiUnavailable("off"); })) throw new AiUnavailable("limit");
  let res: Response;
  try {
    res = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", { method: "POST", signal: AbortSignal.timeout(40_000),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ model: ask.model, max_completion_tokens: ask.maxOut, reasoning_effort: "low", messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.user }],
        response_format: { type: "json_schema", json_schema: { name: ask.name, strict: true, schema: ask.schema } } }) });
  } catch (error) { console.error("[ai] no answer:", error instanceof Error ? error.name : "unknown"); throw new AiUnavailable("failed"); }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    await settle(ask.feature, -guess);
    console.error(`[ai] refused: ${res.status} ${String(body?.error?.type ?? body?.error?.code ?? "").replace(/[^\w-]/g, "").slice(0, 60)}`);
    throw new AiUnavailable([401, 402, 403].includes(res.status) ? "off" : "failed");
  }
  await settle(ask.feature, priceOf(ask.model, body?.usage?.prompt_tokens ?? 0, body?.usage?.completion_tokens ?? ask.maxOut) - guess);
  try { return JSON.parse(body.choices[0].message.content) as T; } catch { console.error(`[ai] unreadable answer: ${body?.choices?.[0]?.finish_reason}`); throw new AiUnavailable("failed"); }
};
