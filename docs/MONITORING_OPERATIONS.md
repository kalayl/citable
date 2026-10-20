# Monitoring deployment and parser review runbook

## Closed by default
No paid subscriptions, customer content publishing, billing or PR execution is enabled. No infrastructure cron is configured by source. Manual finite enqueue creates durable jobs only; a deployed scheduler must invoke `/api/monitoring/cron` with a dedicated bearer credential. Current cron consumes one job per invocation and processes at most three due schedules. This is deliberately bounded, not a claim of minute monitoring throughput. Once-daily Hobby cron alone cannot complete 60-unit daily panels promptly. Verify existing Vercel plan and authorized cadence; never upgrade implicitly.

## Prerequisites, in order
1. Approved consumer collection/use path, customer-facing raw evidence rights, retention/subprocessor review, actual Bright Data account balance and maximum billed unit cost. No invented independently controlled ChatGPT/Perplexity UI locale.
2. Backed-up isolated staging Postgres, migration receipt and rollback procedure. Apply 0000/0001 only when appropriate after inspection (0001 deletes duplicate schedules). Apply additive 0002/0003/0004/0005/0006/0007; transaction functions and immutable triggers are required. Do not generate-only or apply live automatically.
3. Auth environment and separate preview tenant accounts. `POSTGRES_URL` or `DATABASE_URL`, verified authentication, actual release SHA via VERCEL_GIT_COMMIT_SHA or RELEASE_SHA. Never put keys into source/docs.
4. Collector environment: MONITORING_ENABLED=true, MONITORING_USE_APPROVED=true, MONITORING_PARSER_QA_APPROVED=true, BRIGHT_DATA_API_KEY, existing BRIGHT_DATA_SERP_ZONE; positive integer MONITORING_DAILY_UNITS (<=1000), MONITORING_DAILY_MICROS (<=100000000), MONITORING_REQUEST_MICROS (<=1000000). All three scope limits use the same conservative cap, and daily reservations are never refunded. MONITORING_CONCURRENCY defaults to 1, max 5; tenant cap 1. Verify actual costs before setting limits, no implicit spend allowance.
5. Dedicated MONITORING_CRON_SECRET of at least 32 characters; deployment-supported schedule selected and verified by actual timed receipts. No Gateway schedule edits. No callback endpoint is trusted or implemented.
6. Budget-authorized real sample for each surface, provider-task/cost reconciliation, no-overview and search-not-triggered samples, documented latency, timeout/rate-limit/access/schema failure acceptance.
7. Only after preview independent acceptance should parent deploy/promote and verify llmscore.io alias SHA. Preserve previous deployment for rollback.

## Uncertain submissions
A submitting lease expiry or POST transport/read/parse uncertainty is terminal `uncertain_submission`. Never press a new-run button to recover a paid attempt blindly. Operator must inspect provider task/account receipts and bind any known snapshot only after verifying exact prompt/surface/locale/job identity in a reviewed DB operation. Automated recovery/resubmission is intentionally absent. Reservations remain spent. GET polling may resume with bounded Retry-After, max 48 polls and 24h deadline. Missing persistence never falls back to memory.

## Parser feedback and review
Schema/locale/citation relationship drift produces partial observations and `monitoring_parser_reviews` pending rows. Review exact inert raw evidence/hash against official account schema and fixtures. Human reviewer records status=reviewed/rejected, human_note and reviewed_at; no automatic score-weight or parser mutation. Add deterministic fixtures before changing PARSER_VERSION. Keep the previous parser/version and snapshots immutable for baseline comparison. Runtime/parser failures stay in job/attempt receipts even when no raw observation is available. Owners can flag existing evidence for human review through the private screen and read the tenant-scoped queue endpoint. Final parser approval is operator SQL-only; automatic reparsing is not implemented.

## Privacy, retention, notifications
Raw bounded JSON/HTML is private evidence, never executed/rendered as HTML or fetched recursively. Authenticated download only; CSV formula prefixes neutralized. Explicit tenant project deletion cascades raw evidence/experiments/preferences/outbox. Automatic retention purge is not scheduled; review and document a retention duration before activation. Opt-in outbox entries are held/deduped and unsubscribe cancels held entries. No Resend send worker exists: approved sender, final exact copy and real delivery/unsubscribe acceptance are required separately. No actual billing cost is guessed from advertised unit prices.

## Checks
`npm test`, `npm run typecheck`, `npm run lint` (limited static hygiene), `npm run build`.
`TEST_MONITORING_DB=citable_monitoring_test_... npm run test:postgres` uses a dedicated isolated local Postgres database through the installed postgres OS user; tests refuse non-test database names. Legacy PostgreSQL suite additionally needs TEST_POSTGRES_URL.
`TEST_BASE_URL=... TEST_AUTH_SECRET=... npm run test:runtime` against a dedicated local app with matching fixture auth secret. No provider sends.
`npm run readiness` checks actual DB/schema/release and exits nonzero if absent. Dependency presence is not production acceptance. `/api/health` is dynamic and secret-free, reports actual configured/reachable state and a receipt, not proof of timed scheduling.

## Disabled operational completion (0006)
Apply additive 0005/0006/0007 after 0004, staging only first. Paid dispatch-day ledgers are distinct from admission reservation. Explicit MONITORING_OPERATIONS_APPROVED=true plus individual MONITORING_EMAIL_ENABLED / MONITORING_RETENTION_ENABLED / MONITORING_RECOVERY_ENABLED=true gates are required. No gate is set by source.

`POST /api/monitoring/operations` requires separate MONITORING_OPERATIONS_SECRET, JSON operation=email|retention and dryRun=true by default. Sender additionally needs approved EMAIL_FROM, RESEND_API_KEY, trusted AUTH_URL and MONITORING_EMAIL_DAILY_CAP (1-100); immutable outbox id is the Resend idempotency key. Consent/claim/quota are checked transactionally, no raw evidence in email. Accepted provider ID is recorded; unknown send/crash becomes uncertain and is never blindly resent. Unsubscribe link opens a confirmation page; no unimplemented one-click header is advertised. Actual delivery/approved copy verification is still required before activation.

Retention needs MONITORING_RETENTION_DAYS=7..365 and MONITORING_RETENTION_BATCH=1..100. Explicit non-dry-run deletes only terminal old runs with no live jobs, bounded and optionally tenant-scoped. Cascades private evidence/reviews/experiments/outbox; budget ledgers survive and cannot be recycled. Durable operation receipt retained. No purge scheduler configured.

Owned `/api/monitoring/projects/{id}/reconcile` requires humanVerified=true plus receipt reference/note and enabled recovery gate. It never submits a paid POST. Only a matching uncertain consumer scraper job may bind an operator-verified snapshot and resume GET retrieval. Google synchronous request cannot be recovered this way. Reported cost is nullable and must come from receipt, never inferred. Binding identity needs operator verification of prompt/surface/locale/account task; audit reconciliation record remains separate from immutable raw evidence.
