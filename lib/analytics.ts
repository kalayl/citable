import { PostHog } from "posthog-node";
import { createHash } from "node:crypto";
let client: PostHog | null = null;
/** Legacy server tracking is disabled without request-level opt-in. Never forward emails,
 * audited domains, prompts, citations or repository URLs to an analytics vendor. */
export async function captureConsented(event: string, properties: Record<string, unknown>, consent: boolean, anonymousId: string) {
  if (!consent || !/^[a-z_]{1,40}$/.test(event)) return;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY; if (!key || /placeholder/i.test(key)) return;
  client ||= new PostHog(key, { host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com", flushAt: 1, flushInterval: 0 });
  const safe: Record<string, unknown> = {};
  for (const k of ["source", "campaign", "score", "status", "mode", "count"]) if (typeof properties[k] === "number" || (typeof properties[k] === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(properties[k] as string))) safe[k] = properties[k];
  try { client.capture({ distinctId: createHash("sha256").update(anonymousId).digest("hex"), event, properties: safe }); await client.flush(); } catch { /* analytics never breaks product */ }
}
export async function trackAuditStarted(_domain: string, _source: string, _distinctId?: string) {}
export async function trackAuditCompleted(_domain: string, _score: number, _distinctId?: string) {}
export async function trackSignIn(_provider: string, _distinctId?: string) {}
export async function trackGitHubConnect(_repo: string, _distinctId?: string) {}
export async function trackFixPR(_domain: string, _category: string, _prUrl: string, _distinctId?: string) {}
export async function trackCheckout(_product: string, _distinctId?: string) {}
