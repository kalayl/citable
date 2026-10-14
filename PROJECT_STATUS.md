# LLMScore — Project Status & Delivery Plan

_Last reviewed: 2026-10-14_

LLMScore (repo: `citable`, domain: llmscore.io) is an AI-search readiness audit tool: enter a URL, get a 0-100 score across 11 categories (heuristic readiness) with ranked fixes, optional GitHub PR auto-fixes, credits/subscription monetisation, an MCP server, and authenticated visibility projects measuring AI model API answers.

---

## 1. What's Built

### Landing page — solid
- Hero with animated hand-drawn audit animation, live audit widget, category explanations, pricing.

### Audit engine — 11 categories, complete
- llms.txt, llms-full.txt, json-ld, robots (AI-crawler aware), extractability, sitemap, canonicals, og-cards, internal-links, ai-visibility (heuristic), content-gaps.
- DNS-pinned SSRF-safe crawler, weighted scoring, 30s timeout, 1h cache, top-5 ranked fixes.

### Security hardening (this release)
- **SSRF protection**: DNS-pinned fetch with private network/loopback/link-local blocking, redirect validation, 2MB response limit.
- **Cron fail-closed**: CRON_SECRET must be >=24 chars, no placeholder. Lease-based concurrent run prevention.
- **Tenant ownership**: schedule/history/visibility projects are authenticated and owner-scoped. Unowned legacy schedules disabled.
- **Webhook**: signature-only auth, no cookie/middleware gate.
- **GitHub token**: kept server-side in JWT, never exposed to browser session.
- **Checkout/PR disabled**: atomic ledger/domain binding not yet implemented. Honest 503 instead of accepting paid transactions.

### Visibility measurement (this release)
- Authenticated projects with domain, competitors, prompts, repeats.
- OpenAI Responses API adapter with optional web_search tool. Honest mode labelling.
- Does NOT measure ChatGPT consumer UI or Google AI Overviews.
- Daily request budget with fail-closed reserve. Idempotent runs. Run history.
- Share-of-voice with explicit denominators. Citations and URLs. Timestamps/model/provider provenance.
- Safe unconfigured state. No unbounded spend.

### Auth — PIN-based email, GitHub, Google
- NextAuth v5 with Drizzle adapter. PIN flow for email auth. GitHub/Google conditional.
- GitHub token never exposed to client session.

### Credits system — DB-backed with memory fallback
- Plan gating, PR fix quotas, report unlocks. Memory fallback for dev.

### Pages — privacy, terms, onboarding, support, visibility
- Legal pages with honest "operator identity pending" placeholder.
- Onboarding guide. Support and incident runbook.

### Health endpoint — /api/health
- Checks all env prerequisites, reports ready/partial status.

### MCP server — honest errors
- No fake fallback scores. Returns clear error when API unreachable.
- Tools: llmscore_audit, llmscore_category, llmscore_fix.

---

## 2. What's Tested

- **Safety unit tests** (7/7 passing): SSRF, cron auth, owner key, cadence, bounded limit, share-of-voice.
- **TypeScript typecheck**: clean.
- **Next.js build**: succeeds, all routes compiled.
- **MCP protocol smoke**: tools listed, honest errors when API unreachable.

---

## 3. What's NOT Yet Done (genuine blockers)

| Issue | Status | Detail |
|---|---|---|
| Checkout/PR fixes | DISABLED | Needs atomic ledger, domain binding, idempotent debit |
| Paid seats/SSO/SLA/white-label | REMOVED from claims | Not implemented, not sold |
| Alerts | Opt-in only, not implemented | Needs Resend + explicit opt-in |
| Analytics consent/PII redaction | Needed | PostHog configured but consent UI missing |
| Database | Needs Vercel Postgres | All new tables in migration, not applied |
| Provider budget live test | Not done | Needs real OPENAI_API_KEY + verified budget |
| E2E tests | Not written | Playwright installed, no tests |

---

## 4. Required Environment Variables

| Variable | Purpose | Status |
|---|---|---|
| `AUTH_SECRET` | NextAuth JWT signing | Required, must not be placeholder |
| `POSTGRES_URL` | Database connection | Required for all persistent features |
| `CRON_SECRET` | Cron endpoint auth | Required, >=24 chars, no placeholder |
| `GITHUB_CLIENT_ID` | GitHub OAuth | Optional, enables GitHub sign-in + PR fixes |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth | Optional |
| `GOOGLE_CLIENT_ID` | Google OAuth | Optional |
| `GOOGLE_CLIENT_SECRET` | Google OAuth | Optional |
| `RESEND_API_KEY` | Email sending | Optional, enables PIN email |
| `STRIPE_SECRET_KEY` | Payments | Optional, disabled until atomic ledger |
| `STRIPE_WEBHOOK_SECRET` | Webhook signature | Optional |
| `OPENAI_API_KEY` | Visibility measurement | Optional, enables visibility projects |
| `OPENAI_VISIBILITY_MODEL` | Model for visibility | Optional, defaults to gpt-4o |
| `OPENAI_VISIBILITY_MODE` | Model API mode | Optional, "model_api" or "model_api_web_search" |
| `VISIBILITY_DAILY_REQUEST_LIMIT` | Budget cap | Optional, defaults to 50 |
| `UPSTASH_REDIS_REST_URL` | Rate limiting | Optional |
| `UPSTASH_REDIS_REST_TOKEN` | Rate limiting | Optional |
| `NEXT_PUBLIC_POSTHOG_KEY` | Analytics | Optional |
| `SENTRY_DSN` | Error tracking | Optional |
| `EMAIL_FROM` | Sender address | Optional |

---

## 5. Deployment

1. Apply `drizzle/0001_launch.sql` to a backed-up Postgres database.
2. Set all required environment variables in Vercel.
3. `npm run build` — verified passing.
4. `npm run test` — verified passing.
5. `npm run typecheck` — verified passing.
6. Deploy to Vercel. Verify `/api/health` returns "ready" or known "partial".
7. Visibility projects require `OPENAI_API_KEY` and a verified daily budget.
8. Do not enable checkout/PR fixes until atomic ledger is implemented and tested.

---

## 6. Migration Notes

- Unowned legacy schedules are deactivated (`active = 0`). Owners must recreate them.
- Audit snapshots written by the shared cache no longer include a snapshot write; only authenticated/cron runs create snapshots.
- The `tryLocalEngine` fallback in MCP has been removed. MCP returns honest errors when the API is unreachable.
- GitHub access tokens are no longer exposed in the client session object.
