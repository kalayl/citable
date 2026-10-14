import { z } from "zod";
import { safeUrl } from "./safety";
export const ProjectSchema = z.object({
  domain: z.string().max(253).transform((s) => safeUrl(s).hostname),
  brand: z.string().trim().min(2).max(80),
  competitors: z.array(z.object({ domain: z.string().max(253).transform((s) => safeUrl(s).hostname), brand: z.string().trim().min(2).max(80) })).max(5).default([]),
  prompts: z.array(z.object({ id: z.string().min(1).max(80), text: z.string().trim().min(5).max(1000) })).min(1).max(8),
  repeats: z.number().int().min(1).max(3).default(1),
}).superRefine((p, ctx) => {
  if (new Set(p.prompts.map((x) => x.id)).size !== p.prompts.length) ctx.addIssue({ code: "custom", message: "Duplicate prompt IDs" });
  if (new Set([p.domain, ...p.competitors.map((c) => c.domain)]).size !== p.competitors.length + 1) ctx.addIssue({ code: "custom", message: "Duplicate domains" });
});
export type ProjectConfig = z.infer<typeof ProjectSchema>;
export type ProviderMode = "model_api" | "model_api_web_search";
export interface ProviderConfig { provider: "openai"; model: string; mode: ProviderMode; maxTokens: number; requestMicros: number; dailyRequests: number; dailyMicros: number }
export interface VisibilityAnswer {
  promptId: string; prompt: string; repeat: number; answer: string | null;
  citations: { url: string; title?: string; start?: number; end?: number }[];
  mentions: { domain: string; brand: string; found: boolean; cited: boolean }[];
  status: "ok" | "partial" | "failed"; error?: string; model: string; mode: ProviderMode;
  provider: string; timestamp: string; responseId?: string;
  tokenUsage?: { input: number; output: number; total: number };
}
function positive(name: string, max: number): number | null {
  const raw = process.env[name]; if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw); return n > 0 && n <= max ? n : null;
}
/** Explicit activation and cost ceiling are required, even when a working key exists. */
export function getProviderConfig(): ProviderConfig | null {
  if (process.env.VISIBILITY_ENABLED !== "true" || !process.env.OPENAI_API_KEY || /placeholder/i.test(process.env.OPENAI_API_KEY)) return null;
  const model = process.env.OPENAI_VISIBILITY_MODEL;
  // Only reviewed models have a conservative reservation floor. Unknown model
  // pricing cannot silently activate a provider, even with valid credentials.
  if (!model || !["gpt-4o", "gpt-4o-mini"].includes(model)) return null;
  const maxTokens = positive("OPENAI_VISIBILITY_MAX_TOKENS", 1000);
  const requestMicros = positive("VISIBILITY_REQUEST_MAX_MICROS", 1_000_000);
  const dailyRequests = positive("VISIBILITY_DAILY_REQUEST_LIMIT", 200);
  const dailyMicros = positive("VISIBILITY_DAILY_MAX_MICROS", 20_000_000);
  if (!maxTokens || !requestMicros || !dailyRequests || !dailyMicros) return null;
  const mode: ProviderMode = process.env.OPENAI_VISIBILITY_MODE === "model_api_web_search" ? "model_api_web_search" : "model_api";
  if (mode === "model_api_web_search" && process.env.VISIBILITY_WEB_SEARCH_ENABLED !== "true") return null;
  // $0.10 covers this finite <=1000-char prompt / <=1000 output-token panel
  // under the reviewed model pricing, with one search call if enabled. Operator
  // must review pricing and account hard limits again before activation.
  if (requestMicros < 100_000 || dailyMicros < requestMicros) return null;
  return { provider: "openai", model, maxTokens, requestMicros, dailyRequests, dailyMicros, mode };
}
export function modeLabel(mode: ProviderMode): string { return mode === "model_api_web_search" ? "OpenAI Responses API with web search (not consumer ChatGPT)" : "OpenAI model API answer, no search grounding"; }
function cited(url: string, domain: string): boolean {
  try { const h = new URL(url).hostname; return h === domain || h.endsWith(`.${domain}`); } catch { return false; }
}
export function parseAnswer(data: any, project: ProjectConfig, prompt: ProjectConfig["prompts"][number], repeat: number, config: ProviderConfig): VisibilityAnswer {
  const texts: string[] = []; const citations: VisibilityAnswer["citations"] = [];
  for (const item of Array.isArray(data.output) ? data.output : []) {
    if (item.type !== "message") continue;
    for (const part of Array.isArray(item.content) ? item.content : []) {
      if (part.type !== "output_text" || typeof part.text !== "string") continue;
      texts.push(part.text);
      for (const a of Array.isArray(part.annotations) ? part.annotations : []) {
        if (a.type !== "url_citation" || typeof a.url !== "string") continue;
        try { const u = new URL(a.url); if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) continue; } catch { continue; }
        if (!citations.some((c) => c.url === a.url)) citations.push({ url: a.url, title: a.title, start: a.start_index, end: a.end_index });
      }
    }
  }
  const answer = texts.join("\n");
  const entities = [{ domain: project.domain, brand: project.brand }, ...project.competitors];
  const mentions = entities.map((e) => {
    const escaped = e.brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const domainPattern = e.domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return { ...e, found: new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "iu").test(answer) || new RegExp(`(?:^|[^a-z0-9_-])${domainPattern}(?:$|[^a-z0-9_.-])`, "i").test(answer), cited: citations.some((c) => cited(c.url, e.domain)) };
  });
  const status = !answer ? "failed" : data.status === "completed" ? "ok" : "partial";
  return { promptId: prompt.id, prompt: prompt.text, repeat, answer: answer || null, citations, mentions, status,
    error: status === "failed" ? "Provider returned no answer text" : status === "partial" ? "Provider response incomplete" : undefined,
    model: typeof data.model === "string" ? data.model : config.model, mode: config.mode, provider: "openai", timestamp: new Date().toISOString(), responseId: data.id,
    tokenUsage: data.usage ? { input: data.usage.input_tokens || 0, output: data.usage.output_tokens || 0, total: data.usage.total_tokens || 0 } : undefined };
}
export async function queryProvider(project: ProjectConfig, prompt: ProjectConfig["prompts"][number], repeat: number, config: ProviderConfig, fetcher: typeof fetch = fetch): Promise<VisibilityAnswer> {
  const base = { promptId: prompt.id, prompt: prompt.text, repeat, model: config.model, mode: config.mode, provider: "openai", timestamp: new Date().toISOString() };
  try {
    const res = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ model: config.model, input: prompt.text, max_output_tokens: config.maxTokens, store: false,
        tools: config.mode === "model_api_web_search" ? [{ type: "web_search", search_context_size: "low" }] : undefined,
        max_tool_calls: config.mode === "model_api_web_search" ? 1 : undefined }),
    });
    if (!res.ok) { await res.body?.cancel(); return { ...base, status: "failed", answer: null, citations: [], mentions: [], error: `Provider HTTP ${res.status}` }; }
    const reader = res.body?.getReader(); if (!reader) throw new Error("No body");
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 1_000_000) { await reader.cancel(); throw new Error("Too large"); } chunks.push(value); }
    return parseAnswer(JSON.parse(Buffer.concat(chunks).toString("utf8")), project, prompt, repeat, config);
  } catch { return { ...base, status: "failed", answer: null, citations: [], mentions: [], error: "Provider request failed or timed out" }; }
}
export function computeShareOfVoice(answers: VisibilityAnswer[], project: ProjectConfig) {
  const successful = answers.filter((a) => a.status === "ok");
  const denominator = successful.length;
  const totalMentions = successful.reduce((n, a) => n + a.mentions.filter((m) => m.found).length, 0);
  return [{ domain: project.domain, brand: project.brand }, ...project.competitors].map((e) => {
    const mentions = successful.filter((a) => a.mentions.some((m) => m.domain === e.domain && m.found)).length;
    return { ...e, mentions, citations: successful.filter((a) => a.mentions.some((m) => m.domain === e.domain && m.cited)).length,
      denominator, attempted: answers.length, excluded: answers.length - denominator, mentionRate: denominator ? mentions / denominator : null,
      shareOfVoiceDenominator: totalMentions, shareOfVoice: totalMentions ? mentions / totalMentions : null };
  });
}
export function recommendations(answers: VisibilityAnswer[], project: ProjectConfig) {
  return answers.filter((a) => a.status === "ok" && !a.mentions.some((m) => m.domain === project.domain && m.cited)).slice(0, 3).map((a, index) => ({
    id: `rec-${index}`, promptId: a.promptId, prompt: a.prompt, repeat: a.repeat,
    hypothesis: `A clear, sourced answer page for this prompt may improve citation frequency in a repeated provider panel.`,
    action: "Review the cited sources for missing facts and primary evidence. Draft an answer page or improve the relevant existing page; human approval required.",
    evidence: a.citations, baseline: { cited: false, mentioned: a.mentions.some((m) => m.domain === project.domain && m.found) },
    uncertainty: "Exploratory, not a causal prediction. Scores are not changed. Provider answers and sources vary.",
  }));
}
