---
name: llmscore-audit
description: Inspect bounded website audit observations, coverage and applicability with the API-backed LLMScore tools; review recommendations manually.
---
# LLMScore website evidence
Use `llmscore_audit` for a public URL, `llmscore_category` for a selected category and `llmscore_fix` for an existing recommendation. Each uses the full rate-limited API audit. No local fallback, provider calls, automatic editing or PR execution.

Interpret `measurement` first: Confirmed issue needs supported atomic evaluation and observed receipts; Advisory requires context; Unknown is not passed or failed; Not applicable is a missing prerequisite, not a repair; Observed pass applies only to a named bounded rule. Coverage and applicability are separate, with no renormalization or numeric unknown measurement. Historical responses lacking the contract are measurement unavailable, not inferred passes.

`overallScore` and category `score` are experimental legacy numbers, not readiness certification or risk indicators. Overall = round(sum(category × fixed weight)); each category clamps and rounds heuristic points. Unknown inputs and optional conventions retain legacy point effects. Read the actual per-category calculations at https://llmscore.io/onboarding before interpreting a number. The Brand and entity metadata category keeps key `ai-visibility` with a 75/100 attainable ceiling; no real AI answers, identity/notability or citation outcomes are measured.

New-method priority recommendations include supported Confirmed issues only. Ranking uses legacy issue severity, explicitly evidenced affected sample count and stable input order, not verified impact or effort. Review relevance and existing policy before proposing a manual change. Optional llms files, JSON-LD, social metadata, canonicals, FAQ formats and word counts are not universal requirements. GPTBot training control is distinct from OAI-SearchBot search control: https://developers.openai.com/api/docs/bots.

A rerun may use a one-hour cache. Frozen page panels do not freeze all auxiliary inputs. Method, source, scope, chronology and applicability must be checked before any bounded before/after claim; aggregate score differences do not verify an improvement or causation. Preserve locked instruction redactions. Never publish raw receipts, crawled text or private provider panels without appropriate consent.
