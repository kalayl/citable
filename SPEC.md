# LLMScore Gap Spec & Build Plan

**Date:** 2026-10-07 (updated 2026-10-14)
**Status:** Active build, hardened for private preview
**Repo:** ~/dev/citable (Next.js 16, TypeScript, Drizzle, Vercel Postgres)

---

## What Exists (summary)

**Built and working:**
- 11-category audit engine (llms.txt, llms-full.txt, json-ld, robots, extractability, sitemap, canonicals, og-cards, internal-links, ai-visibility heuristic, content-gaps)
- DNS-pinned SSRF-safe crawler with redirect validation and response size limits
- Landing page with hero, workflow diagram, sample report, pricing
- Report page with per-category breakdown, top fixes
- MCP server (stdio): llmscore_audit, llmscore_category, llmscore_fix (honest errors, no fake fallbacks)
- Credits system with DB + memory fallback, plan gating
- Stripe integration (DISABLED until atomic ledger - code complete, returns 503)
- GitHub OAuth + PR fix pipeline (DISABLED until atomic ledger - code complete, returns 503)
- Drizzle schema (sessions, credits, pinCodes, auditCache, NextAuth tables, auditSnapshots, scheduledAudits, visibilityProjects, visibilityRuns, visibilityBudgets, learningRecords)
- Rate limiting (Upstash Ratelimit)
- PostHog + Sentry instrumentation
- Authenticated visibility projects with OpenAI provider adapter
- Privacy, terms, onboarding, support pages
- Health endpoint (/api/health)
- Opt-in shareable readiness reports (no private panels exposed)
- Feedback/learning records API
- Tenant-owned schedule/history with lease-based cron
- Fail-closed CRON_SECRET auth

**DISABLED (code complete, blocked on atomic ledger):**
- PR fixes: returns 503 with honest message
- Stripe checkout: returns 503 with honest message

**Not built:**
- Alerts (opt-in Resend integration for scheduled audit changes)
- E2E tests (Playwright installed, no tests written)
- Analytics consent UI / PII redaction
- Atomic ledger for paid transactions
