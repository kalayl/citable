# LLMScore local stdio MCP

**Most people should use the hosted server instead:** `https://llmscore.io/mcp`. It needs no checkout and gives plain verdicts, exact fixes and tests for unpublished changes. This local one returns the full audit evidence and the old score.

Three API-backed tools, not remote server hosting:

| Tool | Input | Output |
| --- | --- | --- |
|`llmscore_audit`|`{url,fresh?,panelUrls?}`|Complete API audit including methodology/panel/limitations|
|`llmscore_category`|Same plus `category`|Category plus audit provenance and gating state|
|`llmscore_fix`|Same plus `category,issueIndex`|Existing issue/recommendation plus provenance; `recommendationOnly:true`|

Categories: `llms-txt`, `llms-full`, `json-ld`, `robots`, `extractability`, `sitemap`, `canonicals`, `og-cards`, `internal-links`, `ai-visibility`, `content-gaps`. All are heuristic readiness categories, not real AI visibility measurements.

## Run/configure

Use installed checkout dependencies, never an implicit npx download:

```bash
LLMSCORE_API_URL=https://llmscore.io npm run mcp
npm run mcp:test
```

A stdio-compatible client configuration (replace the absolute checkout path):

```json
{"mcpServers":{"llmscore":{"command":"node","args":["--import","tsx","/absolute/path/to/citable/mcp-server/index.ts"],"cwd":"/absolute/path/to/citable","env":{"LLMSCORE_API_URL":"https://llmscore.io"}}}}
```

If the client does not support `cwd`, set `command` to `/absolute/path/to/citable/node_modules/.bin/tsx` and `args` to the absolute server path. Configure the executable locally; this task does not edit any client config. For a local API, use `http://localhost:3000` and separately start `npm run dev`.

The server reserves stdout for JSON-RPC and logs startup/fatal errors to stderr. API failures return MCP `isError:true` with typed error JSON, including Retry-After when supplied. `npm run mcp:test` now fails on red tool failures, rather than reporting them as success. It uses fixture-only actual SDK discovery/calls and subprocess stdio tests, not three production audits.

Every tool calls the configured `POST /api/audit` once and remains subject to admission/rate limits. There is no direct-local fallback if the API is unavailable, no automatic retry, no remote MCP auth/hosting and no new API key. Category/fix are projections of a full audit, not separate cheap crawls. Fix only recommends; API locked instructions stay redacted. Use the shared TypeScript selection functions to project multiple details from one saved receipt without additional API requests.

See [the authoritative developer quickstart](../docs/DEVELOPER_CORE.md) for request fields, response/error contract, frozen-panel limits, cancellation, rate controls, CLI and TypeScript. Exact page-panel rerun is not aggregate score equivalence; auxiliary inputs remain live. Private unfinished routes, billing/PR execution and provider pilots are outside this core.
