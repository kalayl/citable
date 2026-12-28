# LLMScore frontend redesign, 20 October 2026

## Direction and scope

Implemented, not audit-only. Native frontend implementation after coder access failed. No dependency installation, backend, auth policy, billing, scoring, security or provider-budget changes. No deploy or push. The pre-existing untracked `.engineering-task.txt` was preserved.

PAGE: TasteSkill **The product performs**, seed **1210606098**, palette/type kept. APP: **Achromatic ledger**, seed **600299536**, palette/type kept. LLMScore's Inter and green/neutral palette are retained, not replaced by Regeno branding. The one accent belongs to score data; primary controls are near-black.

Idea: On this page, LLMScore's eleven weighted readiness checks become a working audit desk, backed by the actual files the audit reads. The live element is the existing URL audit, not a fabricated dashboard or a simulated score. The app's main question is: what on this domain needs review next? The report leads with the domain, actual readiness score, crawl date and eleven category scores, followed by evidence and ranked manual fixes.

Subject inventory: LLMScore name; eleven category checks; weighted 0–100 score; public URL crawl; ranked fix instructions; one-hour audit cache; separate provider-API evidence; private prompts; owned history; explicitly consented expiring share links; GitHub connection with disabled PR execution; free preview with no paid offer.

Argument and proof:

- Audit website readiness: the real URL form and existing audit endpoint.
- See what the audit reads: excerpts of this repo's `public/robots.txt`, `public/llms.txt` and weights in `lib/audit.ts`.
- Know the next action: issue evidence and manual fix instructions in the report.
- Read all eleven checks: complete directory using `CHECKS` in `app/checks/shared.tsx`.
- Distinguish measurement from heuristics: existing provider-panel provenance and finite-budget requirements.
- Understand the offer: free preview; paid plans and PR execution are not available.

Direction adaptations: the original reel hero conflicted with the explicit no-gimmick request and required multiple real report states which were unavailable. A hero redraw yielded type-edit controls, which are not this product's functionality; the final hero follows the direction's working-product composition instead. The pricing slot was formally redrawn to `pricing-price-as-display-figure` because there is one free preview, not multiple paid plans. Index/icon-rail chrome, tiled generic features and sticky storytelling were not applied where they would contradict real navigation, content or the user's request. The APP report uses the sheet's no-sidebar report convention.

## Implemented changes

- Rebuilt the landing: left-aligned hierarchy, real audit surface, source evidence, complete check directory, clear methodology, truthful provider scope, free pricing, FAQ and designed footer.
- Removed the unsourced 47% statistic, invented 72-score diagram, emoji cards, unavailable PR promise, ornamental headings, dormant `HeroSketch`, gradients, glows and resting card shadows.
- Shared navigation for public, report, comparison, sign-in and private-project screens. Desktop links and a labelled mobile menu. Skip link and visible keyboard focus.
- URL form has a visible label, URL autocomplete, required state, no redundant `https://` prefix, accessible loading/error/result announcements and phone-sized controls.
- Comparison copy now states website readiness, not which site AI understands. Kept comparison endpoint and per-category result functionality.
- Report: readable compact summary, all eleven values, right-aligned tabular figures, real score-history table replacing the unscaled sparkline, full severity words, honest GitHub availability, accessible failed report state.
- Sign-in: removed the cartographer greeting and unavailable subscription/one-click-fix promise. Email and conditional OAuth functionality untouched.
- Sharing and schedule headings/field labels clarified. Consent, expiry, ownership and mutation behavior untouched.
- Analytics consent moved into normal document flow so it no longer covers audit/report content. Consent storage and analytics behavior unchanged.
- Existing limited lint script falsely detected its own literal conflict markers. Changed it to detect actual conflict-marker lines. Did not disable lint or remove tests.

Changed task files: `app/page.tsx`, `app/globals.css`, `app/layout.tsx`, `app/compare/page.tsx`, `app/checks/shared.tsx`, `app/signin/page.tsx`, `app/schedules/page.tsx`, `app/sharing/page.tsx`; `components/SiteFrame.tsx`, `ReadinessEvidence.tsx`, `AuditWidget.tsx`, `Logo.tsx`, `Pricing.tsx`, `ReportView.tsx`, `AccountMenu.tsx`, `SignInForm.tsx`, `PostHogProvider.tsx`, removed `HeroSketch.tsx`; `tailwind.config.ts`; `scripts/static-check.mjs`, `scripts/design-screenshots.mjs`; `tests/e2e/design-regression.spec.ts`; this report and `.taste-skill` evidence.

## Screenshot critique

### ROUND 1, baseline

Seen in one second: centred slogan and decorative workflow.
Idea: generic illustrated audit pipeline, not the working product.
Live thing: URL audit, visually secondary to mock proof.
Layout: hero=centred / workflow=three cards / statistic=isolated figure / checks=split.
Scores: design 5.0, usability 6.0, creativity 4.0, content 5.0; overall 5.1.
Top three issues:
1. `before/desktop-fold.jpg`: invented score and PR-ready graphic dominate actual action. Replaced with working audit and repo-sourced evidence.
2. `before/mobile-fold.jpg`: cramped navigation and headline over three lines. Replaced with consistent mobile menu and two-line title.
3. `before/desktop-page-01.jpg`: unsourced statistic, tiny tracked labels and consent overlay. Removed unsupported proof, normalised text and moved consent into flow.

### ROUND 2, first implementation

Seen in one second: audit desk and readiness heading.
Idea: eleven checks as a working audit desk.
Live thing: real URL audit.
Layout: hero=split / evidence=files+weights / workflow=split list / checks=directory / pricing=flat field.
Scores: design 6.5, usability 7.0, creativity 6.0, content 8.0; overall 6.7 before caps.
Top three issues:
1. `after-round-1/desktop-fold.jpg` and tablet: three-line headline. Shortened to “AI-search readiness”, verified two lines at all widths.
2. Same sheets: analytics panel obscures workflow and pricing. Moved into document flow without changing consent logic.
3. First round had no substantive product evidence. Added real file excerpts and reconciled scoring weights. No fake output or customer measurements added.

### ROUND 3, final

Seen in one second: AI-search readiness and the working audit form.
Idea: a measurement desk, with eleven checks and source files rather than promotional decoration.
Live thing: public URL audit; comparison remains a separate working screen.
Layout: hero=split desk / evidence=source documents / workflow=split list / checks=directory / provider=scope+evidence / pricing=full dark field / FAQ=disclosures / footer=wordmark.
Scores: design 7.5, usability 8.0, creativity 7.0, content 8.0; uncapped overall 7.6.
Strict TasteSkill PAGE cap: **6.0** because its motion-floor inspector still reports `still-page`. This is an explicit documented limitation, not claimed as a full TasteSkill pass. The user's removal of animation gimmicks takes precedence over the generic gallery requirement for eight moving elements. No scroll scenes or moving stock picture were added. APP inspector for comparison: 0 FAIL, 1 WARN (unused-canvas heuristic; visually centred no-sidebar canvas).

Final screenshots were opened at 1440, 768 and 390, including full-page sheets. Heading line counts are 2/2/2; inspector records zero horizontal overflow, no gradients, no emoji and no low-contrast warnings. Residual warnings: more than five text sizes across public content and UI fragments; no photographs/video (software evidence is four actual interface/file fragments); inspector's asymmetric-margin heuristic includes scrollbar geometry despite shared symmetric padding; form outline and repeated source documents/directory rows on mobile serve real controls/peer content. These are not hidden or reported as passes.

## Evidence

All paths relative to the repo:

- Before landing: `.taste-skill/before/{desktop,tablet,mobile}-fold.jpg` and page sheets; measurements in `report.json`.
- Before comparison: `.taste-skill/before-compare/`.
- First round: `.taste-skill/after-round-1/`.
- Final landing: `.taste-skill/after/` at 1440, 768 and 390.
- Final comparison: `.taste-skill/after-compare-final/` at all three widths.
- Report, sign-in, visibility, sharing and schedule screenshots from the latest production build: `.taste-skill/after-production-app/*-{1440,768,390}.png`. Redundant intermediate app captures were removed after final verification.
- Report screenshots use explicitly documented browser fixtures, not a real audit or marketing claim. No fixtures are inserted into product code or served to users.

No found photographs, generated media, customer quotes, provider measurements or benchmark numbers were added. File excerpt sources are local repo public files; score weighting comes from the existing engine. Real local audit requests for example.com and llmscore.io returned “Homepage unavailable or unsafe”; no synthetic success substituted into the backend.

## Verification and limitations

- `npm run typecheck`: passes.
- `npm run lint`: passes the repo's explicitly limited static-hygiene gate. ESLint is not installed; no claim of ESLint coverage.
- `npm run build`: passes; all routes compile. Existing Next middleware deprecation remains, no security/middleware migration attempted.
- `npm test`: command reports 7 safety tests and 9 visibility tests passing. Important existing defect: package script names missing `tests/http.test.ts`; current tsx silently runs the existing test file, so this is not full HTTP-suite coverage. Missing `scripts/readiness.ts` also remains for parent/backend follow-up. No safety tests dropped or package script rewritten to disguise gaps.
- Deterministic new Playwright suite: 4/4 pass on local dev, tests 1440/768/390, reduced motion, heading count, all eleven checks, focus ring, form success/error, comparison, report history/zero values and working navigation/sign-in failure.
- Fresh production build on port 3102: **15/15 Playwright tests pass**, comprising the four new design/state tests plus eleven existing content-page/static-reference tests. Production report/empty-state screenshots saved in `.taste-skill/after-production-app/`. An initial production attempt reused an older server and correctly failed stale-title assertions; a fresh process against the latest build resolved it.
- Real provider runs, login delivery, owned DB history, cron, public share lifecycle, checkout and PR creation were not performed. They require configuration/authority or are intentionally disabled. Frontend rendering tests use bounded browser fixtures and never spend, email or mutate GitHub.
- Existing older E2E tests assert stale hero/button copy and unconditional OAuth availability; new design regression suite is deterministic and reflects current functionality. Full legacy live-crawl E2E suite is not claimed passing.

## Reusable design QA

Run after future frontend changes:

1. `npm run typecheck && npm run lint && npm run build`.
2. Start a **fresh** `next start` process after building, do not reuse a process started against an older build.
3. `BASE_URL=http://localhost:<port> npx playwright test tests/e2e/design-regression.spec.ts --workers=1`.
4. `BASE_URL=http://localhost:<port> node scripts/design-screenshots.mjs`. Inspect all 1440/768/390 PNGs; fixture values are for browser QA only.
5. Verify audit labels, focus, form error/loading states, eleven checks, report timestamps, category values and history. Check zero/missing data honestly.
6. Check page overflow and phone navigation. Ensure consent never overlays content.
7. Reject gradients, glows, decorative monospace, emoji, icon-card grids, invented proof and dormant animation components.
8. Reconcile source-excerpt weights and public file copy with the engine before changing either. Do not promise citation guarantees, paid subscriptions, PR execution or consumer monitoring without verified product capability.

## Deployment

**Not deployed, not pushed.** Parent explicitly instructed no deploy during this task. Next step: parent completes backend serially, resolves environment/readiness blockers, then uses the established Vercel route and verifies the production URL. This task introduces no deployment configuration or live mutations.
