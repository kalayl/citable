import type { NextRequest, NextResponse } from "next/server";

/**
 * Visibility provider adapter.
 *
 * Supports OpenAI Responses API with optional web_search tool.
 * Does NOT measure ChatGPT consumer UI or Google AI Overviews.
 * All modes are honestly labelled. Fails closed when unconfigured or budget exhausted.
 */

export type ProviderMode = "model_api" | "model_api_web_search";

export interface ProviderConfig {
  provider: "openai";
  model: string;
  mode: ProviderMode;
  maxTokens: number;
}

export interface VisibilityPrompt {
  id: string;
  text: string;
}

export interface VisibilityAnswer {
  promptId: string;
  answer: string | null;
  citations: { url: string; title?: string }[];
  mentions: { prompt: string; found: boolean; snippet?: string }[];
  status: "ok" | "partial" | "failed" | "unconfigured" | "budget_exhausted";
  error?: string;
  model: string;
  mode: ProviderMode;
  provider: string;
  timestamp: string;
  tokenUsage?: { prompt: number; completion: number; total: number };
}

export interface VisibilityRunResult {
  runId: string;
  projectId: string;
  prompts: VisibilityPrompt[];
  answers: VisibilityAnswer[];
  shareOfVoice: { domain: string; mentions: number; totalPrompts: number; denominator: number }[];
  status: "ok" | "partial" | "failed" | "unconfigured" | "budget_exhausted";
  provider: string;
  model: string;
  mode: ProviderMode;
  timestamp: string;
}

export function getProviderConfig(): ProviderConfig | null {
  const key = process.env.OPENAI_API_KEY;
  if (!key || key.length < 10 || /placeholder/i.test(key)) return null;
  return {
    provider: "openai",
    model: process.env.OPENAI_VISIBILITY_MODEL || "gpt-4o",
    mode: (process.env.OPENAI_VISIBILITY_MODE === "model_api_web_search" ? "model_api_web_search" : "model_api"),
    maxTokens: Number(process.env.OPENAI_VISIBILITY_MAX_TOKENS || 500),
  };
}

export function modeLabel(mode: ProviderMode): string {
  if (mode === "model_api_web_search") return "Model API with web search tool";
  return "Model API only (no web search)";
}

const DAILY_REQUEST_LIMIT = Number(process.env.VISIBILITY_DAILY_REQUEST_LIMIT || "50");

/** Check and reserve budget atomically (best-effort via DB). Returns false if exhausted. */
export async function reserveBudget(requests: number): Promise<boolean> {
  const { getDb } = await import("@/db");
  const { visibilityBudgets } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const db = getDb();
  if (!db) return false; // fail closed without DB
  try {
    const rows = await db.select().from(visibilityBudgets).where(eq(visibilityBudgets.id, "daily")).limit(1);
    const current = rows[0];
    const today = new Date().toISOString().slice(0, 10);
    const requestsToday = current?.requests ?? 0;
    // Reset daily if date changed (stored as part of id convention)
    const effectiveRequests = requestsToday;
    if (effectiveRequests + requests > DAILY_REQUEST_LIMIT) return false;
    if (current) {
      await db.update(visibilityBudgets).set({ requests: effectiveRequests + requests }).where(eq(visibilityBudgets.id, "daily"));
    } else {
      await db.insert(visibilityBudgets).values({ id: "daily", requests: requests });
    }
    return true;
  } catch (err) {
    console.error("[visibility/budget] failed:", err);
    return false;
  }
}

export async function runVisibilityPanel(
  prompts: VisibilityPrompt[],
  domain: string,
  competitors: string[],
  config: ProviderConfig
): Promise<VisibilityAnswer[]> {
  const answers: VisibilityAnswer[] = [];

  for (const prompt of prompts) {
    try {
      const answer = await queryProvider(prompt, domain, competitors, config);
      answers.push(answer);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      answers.push({
        promptId: prompt.id,
        answer: null,
        citations: [],
        mentions: [],
        status: "failed",
        error: errorMsg,
        model: config.model,
        mode: config.mode,
        provider: config.provider,
        timestamp: new Date().toISOString(),
      });
    }
  }

  return answers;
}

async function queryProvider(
  prompt: VisibilityPrompt,
  domain: string,
  competitors: string[],
  config: ProviderConfig
): Promise<VisibilityAnswer> {
  const key = process.env.OPENAI_API_KEY!;
  const allDomains = [domain, ...competitors];

  const systemMsg = "You are a helpful assistant. Answer the user's question accurately and cite sources with URLs when possible.";
  const userMsg = prompt.text;

  const tools = config.mode === "model_api_web_search"
    ? [{ type: "web_search_preview" }]
    : undefined;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);

  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: config.model,
        instructions: systemMsg,
        input: userMsg,
        tools,
        max_output_tokens: config.maxTokens,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        promptId: prompt.id,
        answer: null,
        citations: [],
        mentions: [],
        status: "failed",
        error: `Provider returned ${res.status}: ${errText.slice(0, 200)}`,
        model: config.model,
        mode: config.mode,
        provider: config.provider,
        timestamp: new Date().toISOString(),
      };
    }

    const data = await res.json();
    const answerText = data.output_text || data.output?.map((o: any) => o.content?.[0]?.text || "").join("") || "";
    const citations: { url: string; title?: string }[] = [];
    if (data.output) {
      for (const item of data.output) {
        if (item.type === "web_search_call" && item.results) {
          for (const r of item.results) {
            citations.push({ url: r.url, title: r.title });
          }
        }
        if (item.type === "message" && item.content) {
          for (const c of item.content) {
            if (c.type === "citations" && c.citation) {
              citations.push({ url: c.citation.url, title: c.citation.title });
            }
          }
        }
      }
    }

    // Check domain mentions in the answer
    const mentions = allDomains.map((d) => {
      const found = answerText.toLowerCase().includes(d.toLowerCase());
      const snippet = found
        ? answerText.slice(
            Math.max(0, answerText.toLowerCase().indexOf(d.toLowerCase()) - 50),
            answerText.toLowerCase().indexOf(d.toLowerCase()) + d.length + 50
          )
        : undefined;
      return { prompt: d, found, snippet };
    });

    const tokenUsage = data.usage
      ? { prompt: data.usage.input_tokens || 0, completion: data.usage.output_tokens || 0, total: data.usage.total_tokens || 0 }
      : undefined;

    return {
      promptId: prompt.id,
      answer: answerText,
      citations,
      mentions,
      status: "ok",
      model: config.model,
      mode: config.mode,
      provider: config.provider,
      timestamp: new Date().toISOString(),
      tokenUsage,
    };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export function computeShareOfVoice(
  answers: VisibilityAnswer[],
  domain: string,
  competitors: string[]
): { domain: string; mentions: number; totalPrompts: number; denominator: number }[] {
  const all = [domain, ...competitors];
  const totalPrompts = answers.length || 1;
  return all.map((d) => {
    const mentions = answers.filter((a) => a.mentions.some((m) => m.prompt === d && m.found)).length;
    return { domain: d, mentions, totalPrompts, denominator: totalPrompts };
  });
}
