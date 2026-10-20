import { createHash } from "node:crypto";
import { z } from "zod";
export const ConsumerSurface = z.enum(["chatgpt_search", "perplexity_search", "google_ai_overview"]);
export type Surface = z.infer<typeof ConsumerSurface> | "openai_responses" | "openai_responses_web_search";
export const LocaleSchema = z.object({ country: z.string().regex(/^[a-z]{2}$/), promptLanguage: z.string().regex(/^[a-z]{2}$/), device: z.enum(["desktop", "mobile"]).default("desktop") });
export type Locale = z.infer<typeof LocaleSchema>;
export type ObservationStatus = "ok" | "partial" | "no_overview" | "search_not_triggered" | "failed";
export interface CollectionInput { surface: z.infer<typeof ConsumerSurface>; prompt: string; promptVersion: string; repeat: number; locale: Locale; requestedAt: string }
export interface Citation { url: string; title: string | null; relation: "inline" | "supporting" | "search" | "attached"; position: number | null; paragraph: number | null }
export interface Observation {
  input: CollectionInput; status: ObservationStatus; reason: string | null; answer: string; citations: Citation[];
  serp?: { completed: boolean; overviewPresent: boolean | null; localeComparable: boolean };
  observed: { country: string | null; interfaceLanguage: string | null; answerLanguage: string | null; device: string | null; model: string | null; sessionProfile: string | null; search: boolean | null; at: string | null };
  provenance: { provider: "brightdata"; apiVersion: string; parserVersion: string; snapshotId: string | null; receivedAt: string; request: object; rawSha256: string; rawBytes: number; reportedMicros: number | null };
  raw: string; qa: string[];
}
export const PARSER_VERSION = "brightdata-2026-10-20.2";
export const MAX_RAW_BYTES = 1_000_000;
export function hash(text: string) { return createHash("sha256").update(text).digest("hex"); }
export function evidence(raw: string) { const bytes = Buffer.byteLength(raw); if (bytes > MAX_RAW_BYTES) throw new Error("evidence_oversize"); return { rawSha256: hash(raw), rawBytes: bytes }; }
export class CollectorError extends Error { constructor(public code: string, public uncertain = false, public retryAfter = 60) { super(code); } }
export type Submission = { kind: "snapshot"; snapshotId: string; request: object } | { kind: "observation"; observation: Observation };
export type Poll = { kind: "pending"; retryAfter: number } | { kind: "observation"; observation: Observation };
export interface Collector { submit(input: CollectionInput): Promise<Submission>; poll(input: CollectionInput, snapshotId: string, request: object): Promise<Poll> }
export function retryAfter(value: string | null, now = Date.now()) { const n = value && /^\d+$/.test(value) ? Number(value) : value ? (Date.parse(value) - now) / 1000 : 60; return Math.min(3600, Math.max(30, Number.isFinite(n) ? n : 60)); }
export async function boundedText(response: Response) { const reader = response.body?.getReader(); if (!reader) throw new CollectorError("empty_response"); let size = 0; const chunks: Uint8Array[] = []; while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_RAW_BYTES) { await reader.cancel(); throw new CollectorError("evidence_oversize"); } chunks.push(value); } return Buffer.concat(chunks).toString("utf8"); }
