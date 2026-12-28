# Developer core: API, TypeScript, CLI and local MCP

## Contract and scope

All wrappers use the single implementation in `lib/audit-client.ts` and response validator/category registry in `lib/audit-contract.ts`. The existing `POST /api/audit` is authoritative; wrappers never run the auditor directly. They do not add services, bypass admission, manage accounts, apply edits, open PRs or invoke AI providers.

This is a Node TypeScript source library inside the private repository, not a published npm SDK or browser SDK. Imports need a TypeScript-aware runner/build already provided by the checkout. No install is required for the documented acceptance commands on the validated checkout.

## API quickstart

```bash
curl --fail-with-body --max-time 65 \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://llmscore.io"}' https://llmscore.io/api/audit
```

Request fields are exactly:

| Field | Meaning |
| --- | --- |
| `url` | Public HTTP(S) URL/domain, at most 2048 characters; audit targets its normalized origin. |
| `fresh` | Optional boolean; bypass default one-hour cached audit. |
| `panelUrls` | Optional 1-10 unique canonical URLs on the audited origin. First is the homepage with trailing slash. No credentials, fragments, private URLs, nonstandard ports or foreign origins. Supplying a panel bypasses the default cache and does not overwrite it. |

The API rejects extra fields/invalid bodies. Browser cross-origin writes are subject to existing same-origin controls. The local CLI/TypeScript/MCP transports do not maintain private auth or billing sessions. Hosted audits remain subject to shared API admission regardless of wrapper/cache choice. Current admission is five audit requests per one-minute window per trusted IP (Upstash sliding window or PostgreSQL fixed window); the present limiter does not change this for subscriptions. This is policy, not a guarantee of permanent quota. Limiter unavailability fails closed with HTTP503, not a counterfeit quota429. Do not automatically retry or loop tests against production.

Typical rate response (illustrative, not a fresh live receipt):

```json
{"error":"Too many audits. Please wait before trying again.","code":"rate_limited","retryAfterSeconds":60,"retryAt":1792557600000}
```

HTTP429/503 include a `Retry-After` header. The shared client exposes `status`, `retryAfterSeconds`, `retryAt` and bounded `apiCode` when provided. It accepts seconds or an HTTP-date header; header takes precedence over body seconds. It reports HTTP503 as `audit_temporarily_unavailable`, network/redirect errors as `api_unavailable`, malformed contracts as `invalid_response`. It never echoes arbitrary server errors, HTML, private endpoint credentials or tokens. API400/403/413/500 become `http_error` with their status. No automatic retries or redirect following.

## Response and provenance

Full audit returns all authoritative fields unchanged after validation: `domain`, `url`, `overallScore`, 11 `categories`, `topFixes`, `crawledAt`, `pagesCrawled`, optional `locked`/`pricing`, and `methodology` when present. Category entries retain keys/names/scores/issues/topFixes, including optional/advisory flags and API-gated redaction. Unknown future fields are preserved, not invented.

Methodology includes `version`, nullable `sourceVersion`, `kind: heuristic-readiness`, `pageUrls`, observed nullable `brandIdentity`, limitations and the exact `panel`:

- `version`, `selection`, `selected`, discovered `excluded` URL/reason entries.
- Each `receipt`: `requestedUrl`, nullable `finalUrl`/`status`, `outcome: ok|failed`, nullable `evaluatedTextSha256`.
- `startedAt`, `finishedAt`, `panelSha256`, `limitations`.

Missing legacy methodology/source remains unknown. Failed coverage stays failed, not zero-confidence success. Hashes describe decoded evaluated HTML, not raw response bytes. Selected HTML pages can be rerun, but auxiliary files and URL status checks remain live. There is no aggregate comparison API or claim of score equivalence, accuracy superiority, causation or real consumer AI visibility. Source SHA is evidence of the server response's claimed source, not cryptographic deployment attestation.

## TypeScript quickstart

```ts
import { AuditClient, AuditClientError, selectCategory, selectFix } from './lib/audit-client';
const client = new AuditClient({ baseUrl: 'https://llmscore.io', timeoutMs: 60000 });
const abort = new AbortController();
try {
  const audit = await client.audit({ url: 'llmscore.io' }, { signal: abort.signal });
  // Reuse this exact receipt: no extra API admission or changed issue ordering.
  const category = selectCategory(audit, 'llms-txt');
  const recommendation = selectFix(audit, 'llms-txt', 0);
  console.log(category.methodology, recommendation.recommendationOnly);
} catch (error) {
  if (error instanceof AuditClientError) console.error(error.toJSON());
}
```

`client.category(request, key)` and `client.fix(request, key, issueIndex)` each request one full audit, then select locally. They are not cheaper/category-only crawls and may receive a newer issue ordering on fresh reruns. Prefer `selectCategory/selectFix` on a saved response when exact receipt continuity matters. `issueIndex` is a non-negative safe integer; out of range yields `issue_not_found`. Fix includes `recommendationOnly:true`, full `issue` and provenance, not a mutation or generated patch.

For a deliberate page-panel rerun: `client.audit({url:audit.url,fresh:true,panelUrls:audit.methodology!.panel!.selected})`. Only do this when budget/admission and a later measurement are intended, not to prove wrapper parity.

Defaults: `LLMSCORE_API_URL` or `http://localhost:3000`; explicit `baseUrl` wins. API base is an HTTP(S) origin without credentials/path/query/fragment. A local API origin is allowed, unlike a private audit target. Total deadline (including body) defaults60s, configurable1-120000ms. Streamed and declared body limits default2MiB, configurable1-8MiB. Cancellation uses `AbortSignal`; CLI handles SIGINT/SIGTERM; MCP propagates request cancellation. API-side audits may continue after a client disconnect; transport cancellation is not a guarantee of remote work cancellation.

## CLI quickstart

```bash
npm run cli -- audit example.com
npm run --silent cli -- audit example.com --json --api-url https://llmscore.io
npm run cli -- category example.com llms-txt
npm run cli -- fix example.com llms-txt 0
npm run cli -- audit example.com --fresh --panel-urls '["https://example.com/"]'
npm run cli -- --help
```

Use `npm run --silent cli` or `node --import tsx scripts/llmscore.ts` for clean machine-readable stdout; npm's default script banner is outside CLI control. Successful `--json` output is JSON only on stdout. Failures are JSON on stderr with empty stdout. Human output shows scores/issues/recommendations and method/source/limitations; use JSON for all exact panel fields. Options: `--json`, `--fresh`, `--panel-urls JSON`, `--api-url ORIGIN`, `--timeout-ms INTEGER`. Invalid/duplicate flags, private target URLs and malformed indices fail before HTTP.

| Exit | Meaning |
| --- | --- |
|0|Success or help|
|2|Invalid input/configuration|
|3|Network, HTTP, oversized or invalid API response|
|4|HTTP429 quota or HTTP503 unavailable|
|5|Deadline exceeded|
|6|Issue index not found|
|130|Cancellation|

Sample CLI error, fixture-style illustration:

```json
{"error":"Too many audits. Wait before retrying.","code":"rate_limited","status":429,"retryAfterSeconds":60,"apiCode":"rate_limited"}
```

## MCP quickstart and acceptance

Use the [local stdio configuration](../mcp-server/README.md). Tools are `llmscore_audit`, `llmscore_category`, `llmscore_fix`. All accept `url`, optional `fresh` and `panelUrls`; category/fix add enum `category`; fix adds integer `issueIndex`. Full audit returns the complete validated API response. Category wraps `category` with provenance; fix wraps `issue` with provenance and recommendation-only flag. This is an intentional improvement over the old stripped-field MCP projection.

```bash
npm run test:developer-core
npm run mcp:test
npm run typecheck
npm run lint
npm test
npm run build
```

Deterministic tests exercise actual SDK in-memory and subprocess stdio startup/discovery/calls plus actual CLI subprocesses against a loopback fixture API. They check all three tools, input/schema parity, noiseless protocol stdout, typed red errors, private target rejection, quota/unavailable, no direct fallback, timeout/body cap/cancellation, locked/null provenance and predictable exits. These fixtures are NOT live measurements. The dated private acceptance receipt records the single actual owned-domain API response separately; it does not authorize user trials, provider/AI calls or a recurring audit loop. Future contract changes should extend these tests before wrappers/docs change.

## Evidence-first public measurement (v8)

The additive `measurement` object has version `bounded-observations-v1`, explicit observations with `outcome` (Confirmed issue, Advisory, Unknown, Not applicable, Observed pass), separate page `coverage` and `applicability` counts, and limitations. It has no numeric score or unknown value. Supported atomic receipt checks produce bounded confirmations and passes; unsupported emitted findings remain unknown or advisory. Missing prerequisites cannot earn repair credit. Categories include their observation projection; issues expose their outcome. Category/fix adapters retain the full measurement and legacy disclosure. Historical API records without this object remain accepted but have unavailable measurement, never inferred passes. Current-method caches reject v7; historical stored records are not rewritten.

`legacyScore` discloses experimental status, false certification/riskIndicator flags, calculation and fixed weights. Existing `score` and `overallScore` fields are compatibility heuristics, not a new adequacy measurement. Overall = round(sum(category × fixed weight)); category = rounded clamped heuristic points. Actual formulae and unknown/optional effects are published at `/onboarding` and every category article. JSON-LD absence is now optional nonpenalty; the Brand and entity metadata category retains `ai-visibility` key and attainable ceiling 75/100. Numeric differences do not establish equivalent inputs or verified improvements. Sharing projects only outcome counts and coverage/applicability, not raw measurement scopes, receipt URLs, private text or provider data.
