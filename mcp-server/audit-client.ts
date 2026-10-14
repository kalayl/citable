/**
 * Audit client for the MCP server.
 *
 * Strategy:
 * 1. If the audit API is reachable (LLMSCORE_API_URL or http://localhost:3000),
 *    POST /api/audit and use the response.
 * 2. Otherwise, return an honest error. Do NOT synthesize fake scores.
 */
import type { AuditResult, CategoryResult } from "../lib/types";

export const CATEGORY_KEYS = [
  "llms-txt",
  "llms-full",
  "json-ld",
  "robots",
  "extractability",
  "sitemap",
  "canonicals",
  "og-cards",
  "internal-links",
  "ai-visibility",
  "content-gaps",
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

function normalizeUrl(url: string): string {
  let u = url.trim();
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return new URL(u).origin;
}

async function tryApi(url: string): Promise<AuditResult | null> {
  const base = process.env.LLMSCORE_API_URL || "http://localhost:3000";
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 60000);
    const res = await fetch(`${base}/api/audit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return (await res.json()) as AuditResult;
  } catch {
    return null;
  }
}

export async function runFullAudit(url: string): Promise<AuditResult> {
  const normalized = normalizeUrl(url);
  const result = await tryApi(normalized);
  if (!result) {
    throw new Error(
      `Could not reach LLMScore API at ${process.env.LLMSCORE_API_URL || "http://localhost:3000"}. ` +
      `Set LLMSCORE_API_URL to your running LLMScore instance. ` +
      `MCP server does not perform local audits without the API.`
    );
  }
  return result;
}

export async function runCategoryAudit(
  url: string,
  category: CategoryKey
): Promise<CategoryResult> {
  const full = await runFullAudit(url);
  const match = full.categories.find(
    (c) => c.key === category || c.name.toLowerCase() === category
  );
  if (match) return match;
  throw new Error(`Category "${category}" not found in audit results`);
}
