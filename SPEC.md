# LLMScore Gap Spec & Build Plan

**Date:** 2026-10-07
**Status:** Active build
**Repo:** ~/dev/citable (Next.js 16, TypeScript, Drizzle, Vercel Postgres)

---

## What Exists (summary)

**Built and working:**
- 9-category audit engine (llms.txt, llms-full.txt, json-ld, robots, extractability, sitemap, canonicals, og-cards, internal-links)
- Landing page with hero, workflow diagram, sample report, pricing
- Report page with per-category breakdown, top fixes, GitHub PR creation
- MCP server (stdio): llmscore_audit, llmscore_category, llmscore_fix
- Credits system with DB + memory fallback, plan gating (free/pro/agency/enterprise/founding_pro)
- Stripe integration (graceful degradation when unconfigured)
- GitHub OAuth + PR fix pipeline (code complete, needs OAuth creds)
- Drizzle schema (sessions, credits, pinCodes, auditCache, NextAuth tables)
- Rate limiting (Upstash Ratelimit)
- PostHog + Sentry instrumentation

**Blocked on Sven (credentials only):**
- GitHub OAuth app, Resend domain, Stripe account, Google OAuth

---

## Gap Analysis (from open-seo + Conqueror competitive review)

### Gap 1: Competitor Comparison (HIGH value, LOW effort)
**Source:** Conqueror ("enter a competitor's website"), open-seo competitor insights
**What:** Side-by-side audit comparison. Enter your URL + competitor URL, see score diff per category.
**Why:** Buyers want to know "am I behind competitors?" - this is the #1 conversion trigger.
**Build:**
- `GET /api/compare?you=a.com&them=b.com` - runs/Cache both audits, returns diff
- `app/compare/page.tsx` - dual-input, side-by-side bars, delta highlights
- Reuse existing audit engine, no new auditors needed

### Gap 2: Score History + Trend (HIGH value, MEDIUM effort)
**Source:** Conqueror ("tracks rankings"), open-seo rank tracking
**What:** Store audit snapshots over time, show score trend, alert on drops.
**Why:** Converts one-time audits into recurring visits. Sticky.
**Build:**
- New `audit_snapshots` table (domain, score, result, createdAt)
- `POST /api/audit` already caches - extend to also write snapshot
- `GET /api/audit/[domain]/history` - returns score timeline
- Trend sparkline in report header
- `POST /api/audit/[domain]/schedule` - webhook for cron-triggered re-audit

### Gap 3: AI Visibility Check (HIGHEST value, MEDIUM effort)
**Source:** Conqueror ("whether ChatGPT or Google AI Overviews mention your brand"), Profound, Peec
**What:** New 10th audit category. Checks if a brand appears in AI-generated answers for relevant queries.
**Why:** This is the #1 gap competitors have. All monitoring tools sell this at $89-250/mo.
**Build (lightweight v1, no LLM API spend):**
- New auditor: `lib/auditors/ai-visibility.ts`
- Checks: brand name presence in structured data, Wikipedia/Wikidata entries, common AI training corpus indicators
- Checks: does the domain appear in Google AI Overviews (scrape via SERP)
- Checks: llms.txt brand mention consistency
- Scores 0-100 based on: brand name in title tags, meta descriptions, JSON-LD Organization schema, Wikipedia link presence, sitemap brand page existence
- v2 (needs LLM API budget): run actual prompts through frontier models

### Gap 4: Agent Skills Distribution (MEDIUM value, VERY LOW effort)
**Source:** open-seo (`npx skills add every-app/open-seo`)
**What:** Downloadable agent skill that wraps the MCP tools into a reusable workflow.
**Why:** Developer distribution channel. Developers adopt skills faster than raw MCP.
**Build:**
- `skill/SKILL.md` - trigger, thinking frame, process for "audit my site for AI readiness"
- `skill/mcp-config.json` - MCP server config snippet
- Distribution via GitHub repo + npm package
- Add to LLMScore landing page

### Gap 5: Content Gap Analysis (MEDIUM value, MEDIUM effort)
**Source:** Conqueror ("find content gaps, rewrite titles"), open-seo keyword research
**What:** New audit category. Identifies missing content that competitors have.
**Why:** Content is why sites get cited (or don't) by AI. Technical readiness without content = invisible.
**Build:**
- New auditor: `lib/auditors/content-gaps.ts`
- Compares sitemap pages vs competitor sitemap (if provided)
- Checks for question-based H2s (extractability already does this partially)
- Identifies pages with thin content (<500 words)
- v2: compare against AI-generated topic list for the domain's industry

### Gap 6: Scheduled Re-audit + Email Alerts (MEDIUM value, needs Resend)
**Source:** Conqueror ("self-running"), open-seo rank tracking
**What:** Weekly re-audit with email alert when score changes.
**Why:** Retention. One-time audits don't create habits.
**Build:**
- `POST /api/audit/schedule` - store schedule (domain, email, frequency)
- Cron endpoint: `GET /api/audit/cron` (Vercel cron) - re-audit scheduled domains
- Email template: score diff + new issues
- Blocked on: Resend credentials

---

## Build Priority

| # | Feature | Effort | Blocked? | Build order |
|---|---------|--------|----------|-------------|
| 1 | Competitor comparison | ~3h | No | Now |
| 2 | Score history + trend | ~4h | No | Now |
| 3 | AI visibility auditor | ~4h | No (v1) | Now |
| 4 | Agent skill | ~1h | No | Now |
| 5 | Content gap analysis | ~3h | No | Now |
| 6 | Scheduled re-audit | ~3h | Yes (Resend) | Defer |

**Total build: ~15h of engineering. All doable without external creds.**

---

## Architecture Decisions

- All new auditors follow existing pattern: `(ctx: CrawlContext) => Promise<CategoryResult>`
- New categories added to audit.ts WEIGHTS and category list
- DB migrations via Drizzle Kit
- New pages use existing Tailwind + sketch design system
- MCP tools updated to expose new capabilities
- No new dependencies unless absolutely needed
