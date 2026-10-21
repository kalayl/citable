# LLMScore (citable)

API-authoritative heuristic AI-search readiness audits. The validated core scores 11 categories and returns issues, recommendation text and sampled-page provenance. This is not a measurement of real AI answers, citations, rankings or conversions.

## Start here

The existing checkout and installed dependencies provide the API, local stdio MCP server, minimal CLI and shared Node TypeScript client. No separately published SDK or remotely hosted MCP service is provided.

```bash
npm run dev                              # local API at http://localhost:3000
npm run cli -- audit example.com          # human-readable output
npm run --silent cli -- audit example.com --json
LLMSCORE_API_URL=https://llmscore.io npm run mcp
npm run test:developer-core               # deterministic client/CLI/actual MCP protocol tests
```

See [API, CLI, MCP and TypeScript quickstarts](docs/DEVELOPER_CORE.md), [MCP client configuration](mcp-server/README.md), and [validated audit scope](docs/CORE_VALIDATION_2026_10_21.md).

## Capabilities and limits

- Public `POST /api/audit` accepts `{ url, fresh?, panelUrls? }`. Admission/rate control remains at the API for every wrapper, including cache hits.
- Categories: llms.txt, llms-full.txt, JSON-LD, robots, extractability, sitemap, canonicals, OG cards, internal links, AI metadata readiness and content-gap heuristics. The last two are not actual consumer AI visibility or verified competitor coverage.
- `fix` returns recommendations only. Billing, PR execution and unfinished private/auth/provider routes are not part of this developer core. Instructions gated by the API remain locked/redacted.
- Exact HTML page-panel receipts and frozen rerun input are available. Auxiliary inputs are live; aggregate-score/category equivalence and causal outcomes remain unverified.
- No fallback to direct local auditing, automatic retry, new auth, remote MCP, package publication or SDKs in other languages.

## Development checks

```bash
npm run typecheck
npm run lint                 # limited static hygiene, not ESLint
npm test                     # safety and existing deterministic unit tests
npm run mcp:test             # red failures fail the command; fixtures, not live audits
npm run build
```

Database/integration acceptance has separate prerequisites and is not implied by unit fixtures or dependency readiness. Preserve existing protected deployments and operator documentation.
