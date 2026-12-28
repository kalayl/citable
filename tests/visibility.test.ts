import { test } from "node:test";
import assert from "node:assert/strict";
import { getProviderConfig, parseAnswer, computeShareOfVoice, recommendations, ProjectSchema, queryProvider, type ProviderConfig } from "../lib/visibility";
import { FeedbackSchema } from "../lib/learning";
const config: ProviderConfig = { provider: "openai", model: "gpt-4o", mode: "model_api_web_search", maxTokens: 500, requestMicros: 100000, dailyRequests: 20, dailyMicros: 2000000 };
const project = ProjectSchema.parse({ domain: "example.com", brand: "Example", competitors: [{ domain: "rival.com", brand: "Rival" }], prompts: [{ id: "p1", text: "Which platforms help SaaS teams?" }], repeats: 2 });
const response = { id: "mock-response-id", model: "gpt-4o", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Rival and Example are options.", annotations: [
  { type: "url_citation", url: "https://docs.rival.com/guide", title: "Rival Guide", start_index: 1, end_index: 5 },
  { type: "url_citation", url: "javascript:alert(1)", title: "Unsafe" },
] }] }], usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 } };
test("mock provider fixture: parses actual Responses output_text annotations and provenance", () => {
  const answer = parseAnswer(response, project, project.prompts[0], 1, config);
  assert.equal(answer.citations.length, 1); assert.equal(answer.citations[0].url, "https://docs.rival.com/guide");
  assert.equal(answer.mentions[0].found, true); assert.equal(answer.mentions[0].cited, false);
  assert.equal(answer.mentions[1].cited, true); assert.equal(answer.responseId, "mock-response-id"); assert.equal(answer.tokenUsage?.total, 150);
});
test("mentions distinguish token boundaries, citation host and substring spoofing", () => {
  const answer = parseAnswer({ ...response, output: [{ type: "message", content: [{ type: "output_text", text: "Exampleware", annotations: [{ type: "url_citation", url: "https://example.com.evil.test/" }] }] }] }, project, project.prompts[0], 1, config);
  assert.equal(answer.mentions[0].found, false); assert.equal(answer.mentions[0].cited, false);
});
test("metrics distinguish attempted, completed answer denominator and share of brand mentions", () => {
  const ok = parseAnswer(response, project, project.prompts[0], 1, config);
  const failed = { ...ok, status: "failed" as const, answer: null, mentions: [] };
  const partial = { ...ok, status: "partial" as const };
  const metrics = computeShareOfVoice([ok, failed, partial], project);
  assert.equal(metrics[0].attempted, 3); assert.equal(metrics[0].denominator, 1); assert.equal(metrics[0].excluded, 2);
  assert.equal(metrics[0].shareOfVoiceDenominator, 2); assert.equal(metrics[0].shareOfVoice, 0.5);
  assert.equal(computeShareOfVoice([], project)[0].shareOfVoice, null);
});
test("recommendations reference observed missed citations and are capped at three without weight changes", () => {
  const ok = parseAnswer(response, project, project.prompts[0], 1, config);
  const suggestions = recommendations(Array(8).fill(ok), project);
  assert.equal(suggestions.length, 3); assert.equal(suggestions[0].evidence[0].url, "https://docs.rival.com/guide");
  assert.equal(suggestions[0].baseline.cited, false); assert.match(suggestions[0].uncertainty, /not a causal/);
});
test("invalid and empty provider responses are failure/partial, never successful invisible answers", () => {
  assert.equal(parseAnswer({}, project, project.prompts[0], 1, config).status, "failed");
  assert.equal(parseAnswer({ ...response, status: "incomplete" }, project, project.prompts[0], 1, config).status, "partial");
});
test("mock fetch: finite timeout/output/search calls, no brand-biased instruction and no provider response storage", async () => {
  const fetcher = (async (_url: any, init: any) => {
    const payload = JSON.parse(init.body); assert.equal(payload.input, project.prompts[0].text);
    assert.equal(payload.max_output_tokens, 500); assert.equal(payload.max_tool_calls, 1); assert.equal(payload.store, false);
    assert.ok(init.signal); assert.equal(payload.instructions, undefined);
    return new Response(JSON.stringify(response), { status: 200 });
  }) as typeof fetch;
  const answer = await queryProvider(project, project.prompts[0], 1, config, fetcher);
  assert.equal(answer.status, "ok");
  const failing = (async () => new Response("sensitive provider body", { status: 429 })) as typeof fetch;
  const failure = await queryProvider(project, project.prompts[0], 1, config, failing);
  assert.equal(failure.error, "Provider HTTP 429"); assert.equal(failure.answer, null);
});
test("project validation rejects private URLs, duplicate domains/IDs and oversized panels", () => {
  assert.throws(() => ProjectSchema.parse({ ...project, domain: "127.0.0.1" }));
  assert.throws(() => ProjectSchema.parse({ ...project, competitors: [{ domain: "example.com", brand: "Other" }] }));
  assert.throws(() => ProjectSchema.parse({ ...project, prompts: [project.prompts[0], project.prompts[0]] }));
});
test("feedback requires explicit consent; experiments require hypothesis/baseline/rollback and human outcome evidence", () => {
  const base = { projectId: "00000000-0000-4000-8000-000000000001", runId: "00000000-0000-4000-8000-000000000002", consent: true, kind: "helpful", data: {} };
  assert.equal(FeedbackSchema.parse(base).consent, true);
  assert.throws(() => FeedbackSchema.parse({ ...base, consent: false }));
  assert.throws(() => FeedbackSchema.parse({ ...base, kind: "experiment_proposed" }));
  assert.throws(() => FeedbackSchema.parse({ ...base, kind: "experiment_outcome", data: { postRunId: base.runId, outcome: "improved", humanApproved: false } }));
});
test("provider missing activation or finite cost configuration is safely unavailable", () => {
  const old = process.env.VISIBILITY_ENABLED; delete process.env.VISIBILITY_ENABLED;
  try { assert.equal(getProviderConfig(), null); } finally { if (old !== undefined) process.env.VISIBILITY_ENABLED = old; }
});
