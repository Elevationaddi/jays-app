# Implementation status

Plan: [implementation-plan.md](implementation-plan.md). Decisions: [adr/](adr/README.md).

| Phase | Scope                                                        | Status                                |
| ----- | ------------------------------------------------------------ | ------------------------------------- |
| 0     | Monorepo, local Docker, env schema, CI, ADRs                 | Merged (PR #1)                        |
| 1     | Identity, roles, memberships, bilingual gateway              | Merged (PR #2)                        |
| 2     | Merchant onboarding, approval, categories, media, storefront | Merged (PR #3)                        |
| 3     | Catalog, inventory, cart, multi-seller checkout (mock PSP)   | Merged (PR #4)                        |
| 4     | Services, staff, availability, booking holds                 | Merged (PR #5)                        |
| 5     | Ledger, refunds, payouts, reconciliation (mock PSP)          | Merged (PR #6); real PSP needs D3, D5 |
| 6     | Fulfillment, reviews, support, notifications, dashboards     | Merged (PR #7); D7, D12, D14 assumed  |
| 7     | RTL/accessibility, hardening, backups, observability, pilot  | Merged (PR #8); pilot not started     |

| 8 | Complete application functionality | 8.1 to 8.8 merged (PRs #9 to #14, #16 to #19) |
| 9 | Provider integrations in test mode (Stripe, Resend, FCM, Supabase) | Merged (PRs #20, #21, #22) |
| 10 | Vercel deployment design (replaces AWS) | Merged (PR #23); nothing deployed |
| 11 | Security, QA, app store preparation | Merged (PR #24); real devices not tested |
| 12 | Pilot preparation (Abu Dhabi) | Built (PR #25); pilot not launched, needs founder approval |
| 13 | Private staging preparation, image privacy, scanner and backup reviews | Built; **not deployed** (waits for Vercel plan and spending confirmation) |
| 14 | Screen audit, fixes and design handoff | Merged (PR #28); design not started, waits for founder approval |
| 15 | Founder decisions of 29 November: scanner and backup reviews, Vercel bundle check, Stripe card entry, design handoff update | Merged (PR #29) and PR #30; **nothing deployed** |
| 16 | Five approved platforms and marketplace completion (promotions, campaigns, saved venues, location lists, category and brand pages, business clients, promotions and settings, admin customers) | Merged (PRs #31, #32); **nothing deployed** |
| 17 | Brief of 30 November: notification centre and preferences, admin alerts, change password and devices, business password recovery, waitlist view, code history, featured curation, promotion eligibility | Built (PR #34); **nothing deployed** |
| 18 | Brief of 3 December: processing-fee ledger (A7), business two-step sign-in, invitation links, cacheable images, job health and uptime check, crash handling, browser tests and real ClamAV in CI, Android build workflow, inactive SMTP adapter, race and security scripts, A2/A3/A6 investigations | Merged (PRs #38, #40); staging blocked on the Render workspace |

**Mandatory constraint (29 November 2026, widened 30 November): five approved platforms only** (Claude, including Claude Code and Claude Design; ChatGPT; Vercel; GitHub; Render). No other provider is authorized, including AWS, Google Cloud, Azure, Oracle, Cloudflare, Neon, Railway, Upstash, MongoDB Atlas, Redis cloud hosting, Sentry and Twilio. Supabase, Stripe, Resend and Firebase are inactive optional adapters. See [ADR-0041](adr/0041-five-approved-platforms.md), the [founder decision register](FOUNDER_DECISIONS.md), [infrastructure costs](INFRASTRUCTURE_COSTS.md), the [founder setup guide](FOUNDER_SETUP_GUIDE.md) and the [launch checklist](LAUNCH_CHECKLIST.md). (It replaces the 28 November rule of ADR-0024.)

### Revised decisions applied

- **Travel fees:** no longer carry commission ([ADR-0025](adr/0025-travel-fees-home-cancellations-pilot-promotion.md)). The booking ledger line leaves the travel fee out of the commission base, and a test checks it.
- **Home-visit cancellations:** built in 8.8 ([ADR-0027](adr/0027-booking-policies-and-component-amounts.md)); the rule is still proposed until a consumer-protection review.
- **Pilot promotion:** built in phase 12 ([ADR-0034](adr/0034-pilot-promotion.md)).

## Phase 18: Brief of 3 December 2026

Decisions: [ADR-0046](adr/0046-fees-two-step-sign-in-invitations.md), [ADR-0048](adr/0048-delivery-monitoring-email-adapter-scanning-spike.md), [production database and Web Push](PRODUCTION_DATABASE_AND_WEB_PUSH.md). Low-stock alerts, risk flags, the incident register, central settings, password change, active sessions, business password recovery, the waitlist and featured items already existed (phases 16 and 17) and were not rebuilt; the audit's feature matrix predates PR #34.

| Area                                                      | Locally                       | CI                                        | Hosted staging        |
| --------------------------------------------------------- | ----------------------------- | ----------------------------------------- | --------------------- |
| Processing-fee ledger, both bearers                       | Integration test              | Passed                                    | Not run (no database) |
| Business two-step sign-in, invitation links               | Integration and browser tests | Passed                                    | Not run               |
| Cacheable image URLs, documents never cached              | Unit and integration tests    | Passed                                    | Not run               |
| Job health endpoint, uptime workflow (off)                | Integration test              | Passed                                    | Not run               |
| Crash recovery and reports                                | Unit tests                    | Passed                                    | Not run               |
| Browser smoke (9 checks) and real ClamAV EICAR            | Passed                        | Passed                                    | Not run               |
| Checkout race (T04), booking race (T07) on full demo data | Passed                        | Not in CI                                 | Not run               |
| Security probe                                            | 10/10 with demo accounts      | 9/9, T03 skipped (no demo accounts in CI) | Not run               |
| Restore drill on demo data                                | Passed (2 s)                  | Passed                                    | Not applicable        |
| Inactive SMTP adapter (TLS required)                      | Unit tests                    | Passed                                    | Not applicable        |
| Android debug build workflow                              | Not run                       | Not run (manual)                          | Not applicable        |

## Phase 17: Brief of 30 November 2026

Decision: [ADR-0043](adr/0043-notification-centre-and-curation.md). The brief was checked against the repository first, and only real gaps were built. **Nothing is deployed, no account was created and nothing was bought.**

| Area                                                                      | Completed development | Locally tested             | Staging-tested | Status                                                      |
| ------------------------------------------------------------------------- | --------------------- | -------------------------- | -------------- | ----------------------------------------------------------- |
| Notification preferences (customers and business users)                   | Yes                   | Integration test           | No             | Implemented                                                 |
| Admin notification centre: unread count, read state, history, preferences | Yes                   | Integration test           | No             | Implemented                                                 |
| Business review, commission and password-change notices (EN, AR)          | Yes                   | Integration test           | No             | Implemented                                                 |
| Change password and device sign-out (customer C-35, business B-41)        | Yes                   | Integration test           | No             | Implemented                                                 |
| Business password recovery (B-38)                                         | Yes                   | Existing reset tests       | No             | Implemented; codes by assisted delivery (no email provider) |
| Business waitlist view (B-40) and code history (B-39)                     | Yes                   | Integration test           | No             | Implemented                                                 |
| Featured products and businesses (admin A-40, customer homes)             | Yes                   | Integration test           | No             | Implemented; editorial rule proposed                        |
| Promotion eligibility and first-purchase codes                            | Yes                   | Unit and integration tests | No             | Implemented (business-funded only)                          |
| Admin alerts page (A-39)                                                  | Yes                   | Integration test (API)     | No             | Implemented                                                 |

Tests on 30 November 2026: 374 unit and 248 integration tests pass; lint, format and typecheck are clean.

## Phase 16: Five approved platforms and marketplace completion

Decisions: [ADR-0041](adr/0041-five-approved-platforms.md) (mandatory five-platform rule) and [ADR-0042](adr/0042-marketplace-completion.md) (marketplace completion). **Nothing is deployed, no account was created and nothing was bought.**

| Area                                                                                                                                               | Completed development | Locally tested                                                   | Staging-tested | Status                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------- | -------------- | ---------------------------------------------------------- |
| Files in a private Vercel Blob store, served through signed API links                                                                              | Yes                   | Adapter tests                                                    | No             | Implemented                                                |
| Simulated payments persisted in PostgreSQL, signed webhooks retried by cron, refunds locked                                                        | Yes                   | `simulated-store.int.test.ts`                                    | No             | Simulated (production refuses it)                          |
| In-app notifications only; assisted sign-up and password codes issued by support; one-time admin invitation links                                  | Yes                   | `marketplace.int.test.ts`                                        | No             | Implemented; self-service recovery is a production blocker |
| Business-funded promotion codes for orders and bookings (VAT and commission on the net price, row lock for limits, derived usage, refusal reasons) | Yes                   | 8 domain tests and integration tests incl. a concurrent last use | No             | Implemented; defaults proposed                             |
| Platform campaigns joined by business codes; shown on the customer homes                                                                           | Yes                   | Integration test                                                 | No             | Implemented                                                |
| Saved venues, location lists (distance in SQL from branch coordinates), category, subcategory and brand pages                                      | Yes                   | Integration and state tests                                      | No             | Implemented                                                |
| Business clients (notes, tags), promotions and settings (team alerts, default low-stock level, support contact)                                    | Yes                   | Integration tests incl. tenant isolation                         | No             | Implemented                                                |
| Admin customers (search, restrict and reinstate with sessions ended), promotion moderation                                                         | Yes                   | Integration tests                                                | No             | Implemented                                                |
| Web sign-in kept across reloads (refresh token in `sessionStorage`)                                                                                | Yes                   | State test                                                       | No             | Implemented                                                |
| Demo data: promotions, campaign, coordinates, saved venues, client notes                                                                           | Yes                   | Small local run                                                  | No             | Implemented                                                |
| File backups (images and documents, weekly, separate keys, no plaintext on disk)                                                                   | Yes; switched off     | Export and import round trip                                     | No             | Switched off until approved                                |
| Staging workflows for Render and Vercel Blob; env templates; docs                                                                                  | Yes                   | –                                                                | No             | Prepared                                                   |

### Verified locally (2026-11-29)

- Unit tests: 370 passed across 13 packages (domain 152, API 83, customer 38, config 25, business 25, i18n 10, ui 9, worker 9, admin 6, contracts 5, api-client 5, db 3).
- Integration tests against PostgreSQL: 239 passed in 31 files, including the 17 marketplace tests and the simulated payment store tests. One campaign test was made independent of campaigns left by earlier runs.
- Lint, typecheck and formatting clean; OpenAPI regenerated.
- Demo data: small local load with promotions, a campaign, branch coordinates, saved venues and client notes.

### Known limitations

- **Production blockers:** no production database, no malware scanner host, no regulated payment provider, no email provider (LAUNCH_CHECKLIST.md).
- Platform-funded discounts are not built (tax and ledger review first).
- Render Free databases expire after 30 days: staging is rebuilt monthly.
- Phone push is off (`PUSH_PROVIDER=none`); notifications are in the app only.

### Rollback

Revert the PR. Migrations are additive (new tables for promotion codes and redemptions, campaigns, saved venues, client notes, business settings, simulated payment objects and events; new columns for booking discounts and account restriction (branch coordinates already existed)); a reverse migration drops them. Switching back to another provider needs its adapter re-enabled by configuration and the founder's approval.

## Phase 15: Founder decisions of 29 November 2026 and final preparation

Decisions: [ADR-0036](adr/0036-image-privacy-and-scanner-review.md) (Render Free assessment), [ADR-0037](adr/0037-encrypted-backups.md) (backup destination approved, not switched on), [ADR-0040](adr/0040-stripe-card-entry.md) (card entry). **Nothing is deployed, no account was created and nothing was bought.**

| Area                                                                                                                                                                                      | Completed development                                                 | Locally tested                                                                                                                                                                                | Staging-tested | Real-provider-tested                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------- |
| ClamAV measured; Render Free assessed for the scanner                                                                                                                                     | Review ([CLAMAV_HOSTING_REVIEW.md](CLAMAV_HOSTING_REVIEW.md) §3, §3a) | ClamAV 1.5.4 with the full signature set: 970 MB resident after an 11 s load, 1.9 GB during reload, fails under a 512 MB limit; EICAR detected; repo provider test passed against local clamd | –              | **Render not deployed** (rejected on the measurements: 512 MB, sleeps, no disk) |
| Encrypted backups to a private GitHub repository (daily, 30 days, integrity, alerts, staleness check, offline copy, restore check)                                                        | Yes; switch `BACKUPS_ENABLED` off                                     | CI restore drill with age and openssl on test and demo data (89 tables); tampered and corrupt dumps refused                                                                                   | No             | **No** (no backup repository yet; not switched on)                              |
| Supabase session pooler for migrations and backups (IPv4)                                                                                                                                 | Docs and workflows                                                    | –                                                                                                                                                                                             | No             | No                                                                              |
| Vercel bundle check: trace the API function like Vercel, run Sharp and the health route from the bundle                                                                                   | Yes, in CI                                                            | 2,491 files, 48.7 MB (limit 250 MB); Sharp strips EXIF/GPS and rotates; `/v1/health` 200                                                                                                      | No             | No Vercel deployment                                                            |
| Stripe card entry: Payment Element on web checkout and booking; card payment page `/pay` for phones                                                                                       | Yes (test mode)                                                       | 5 unit tests; smoke test with Stripe faked (8 of 8); English and Arabic checked in a browser                                                                                                  | No             | **No** (needs Stripe test keys)                                                 |
| Dependency advisories (`@vercel/nft` glob)                                                                                                                                                | Override                                                              | `pnpm audit`: none                                                                                                                                                                            | –              | –                                                                               |
| Portal audit re-run with the demo data                                                                                                                                                    | `lang` on per-language template forms                                 | 248 page views: 0 load failures, 0 accessibility violations, 0 RTL or overflow problems; 77 English-on-Arabic hits, all typed fictional data or deliberate English columns                    | No             | –                                                                               |
| Design handoff update: card payment screen (C-30), implemented / incomplete / proposed status, journeys by role, design system requirements, CSV status columns, storyboard payment steps | Yes                                                                   | Generated from code                                                                                                                                                                           | –              | –                                                                               |
| Founder setup guide: GitHub backup repository, Render (not needed), accounts now vs after design                                                                                          | Yes                                                                   | –                                                                                                                                                                                             | –              | –                                                                               |

## Phase 14: Screen audit, fixes and design handoff

Decision: [ADR-0039](adr/0039-screen-audit-mode-switch-push-offboarding.md). Handoff: [docs/design-handoff/](design-handoff/README.md). **Nothing is deployed and no redesign has started** (the founder approves the visual designs first).

| Area                                                                                                                                          | Completed development                         | Locally tested                                                                                   | Staging-tested | Real-provider-tested             |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------- | -------------------------------- |
| Audit of all 95 screens (both languages; portals at 1440 and 390 px with axe-core, links, overflow, Arabic)                                   | Yes                                           | 248 portal page views: 0 accessibility violations, 0 broken links, 0 sideways overflow (was 137) | No             | –                                |
| Manage Products / Manage Services switch; gateway "Open workspace" fixed                                                                      | Yes                                           | Unit tests (`resolveMode`, `modeHome`); screenshots                                              | No             | –                                |
| Untranslated codes on Arabic admin pages; customer plurals and order progress                                                                 | Yes                                           | Integration test (order list); screenshots                                                       | No             | –                                |
| Device push registration, token refresh, permission button, sign-out unregister                                                               | Yes (Android; iOS needs the Firebase iOS SDK) | 5 unit tests; web build                                                                          | No             | **No** (no Firebase project yet) |
| Leave a business; admin suspend and reactivate                                                                                                | Yes                                           | 2 integration tests                                                                              | No             | –                                |
| Signed URL and secret query redaction in request logs                                                                                         | Yes                                           | 3 unit tests with real pino-http                                                                 | No             | –                                |
| Webhook security: future timestamps, malformed headers and bodies, oversized body                                                             | Yes                                           | 1 unit and 1 integration test (mock Stripe HTTP)                                                 | No             | No                               |
| Dependency advisories                                                                                                                         | `minimatch` override                          | `pnpm audit`: none                                                                               | –              | –                                |
| Design handoff: spec, 95 screen specifications, inventory CSV, 186 screenshots, storyboard PDF (15 diagrams), Claude Design prompt, checklist | Yes                                           | Generated from code by `scripts/design-handoff/`                                                 | –              | –                                |

- **Incomplete workflows found and not fixed:** Stripe card entry on checkout and booking (mock payment step only; needs Stripe test keys); push on iOS; uploads blocked in production until a scanner is hosted. Requirement items with no screen: see [13-gaps.md](design-handoff/13-gaps.md).

## Phase 13: Private staging preparation

Decisions: [ADR-0035](adr/0035-private-staging.md) (staging), [ADR-0036](adr/0036-image-privacy-and-scanner-review.md) (Sharp, scanner review), [ADR-0037](adr/0037-encrypted-backups.md) (backups, proposed). Runbook: [STAGING.md](STAGING.md). **Nothing is deployed.** The founder must first confirm the Vercel plan (Pro), usage and Spend Management. The connector shows the team and one unrelated project, but not the plan.

| Area                                                                                                                              | Completed development                   | Locally tested                                                                                            | Staging-tested                    | Real-provider-tested          |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------- |
| API staging gate (`x-staging-access`), noindex, `robots.txt`                                                                      | Yes                                     | Unit tests; CI container check                                                                            | No                                | –                             |
| Invite-only registration (`SIGNUP_MODE=allowlist`)                                                                                | Yes                                     | Unit tests                                                                                                | No                                | –                             |
| Document uploads off in staging (`DOCUMENT_UPLOADS=disabled`)                                                                     | Yes                                     | Configuration tests                                                                                       | No                                | –                             |
| Demonstration-data notice (portals, customer app) and portal noindex                                                              | Yes                                     | Typecheck, build                                                                                          | No                                | –                             |
| Customer web staging build: `robots.txt` and noindex meta                                                                         | Yes                                     | Script run locally                                                                                        | No                                | –                             |
| Separate staging projects (cron on Production), Vercel Authentication                                                             | Documented                              | –                                                                                                         | No                                | –                             |
| Sharp re-encoding: EXIF/GPS removed, orientation, limits, bomb and corrupt-file refusal                                           | Yes                                     | 7 unit tests; upload integration tests                                                                    | No (Vercel runtime check pending) | –                             |
| ClamAV                                                                                                                            | Unchanged adapter; local Docker service | Real `clamd` 1.5.4 with a local test signature (official databases blocked by the environment's network)  | No                                | No (no host)                  |
| Encrypted backups with `age` public keys                                                                                          | Scripts                                 | Restore drill passed (age and openssl)                                                                    | No                                | No (destination not approved) |
| Fictional demonstration dataset through the real flows ([DEMO_DATA.md](DEMO_DATA.md), [ADR-0038](adr/0038-demonstration-data.md)) | Yes; two manual staging workflows       | Full set loaded locally (23 businesses, 70 orders, 156 bookings) in 81 s; small set in CI on every change | No (needs the staging secrets)    | –                             |
| Production readiness refuses demo data or a non-production database marker                                                        | Yes                                     | 4 integration tests                                                                                       | No                                | –                             |
| Restore drill on the demonstration data                                                                                           | Yes                                     | Passed locally (90 tables, ledger balanced); runs in CI                                                   | No                                | No (destination not approved) |

- **Fixed while building the dataset:** a re-encoded image slightly larger than its declared upload size was refused. The clean copy is now checked against the hard limit (regression test in `uploads.test.ts`).
- **Security blockers:** malware scanner host (production refuses to start without one); document uploads stay off in staging.
- **Deployment blockers:** Vercel plan, usage and spending controls to confirm; Supabase, Resend, Stripe test and Firebase staging accounts to create (setup guide); a domain is needed for Resend to email testers.
- **Financial blockers:** none added. Live payments stay refused by configuration.

## Phase 12: Pilot preparation (Abu Dhabi)

Decision: [ADR-0034](adr/0034-pilot-promotion.md). Plan: [PILOT_PLAN.md](PILOT_PLAN.md). **The pilot has not been launched** and no business was enrolled outside local demo data.

- **Pilot promotion:** a finance admin records each founder-approved business with the approval reference. The commission engine applies 0% at capture for 30 days, then the normal fee rules (category rates included) apply again on their own. Once per business, never retroactive, can be ended early with a reason, audited.
- **Admin Pilot page:** enrolled businesses against the 30 product and 20 service targets, windows, state, sales during the offer, approval reference, a flag for businesses outside Abu Dhabi.
- **Business portal:** finance banner with the end date, days left and the following rate.
- **Notices:** 7 days and 1 day before the end, in the app and by email, English and Arabic, sent once each from the hourly finance job.
- **Tests:** domain unit tests for the window and 3 integration tests. Integration total: 212 passing on a fresh database. Checked in a local browser: recording an offer on the Pilot page and the banner on the business finance page.
- **Not done:** the daily backup schedule (needs the founder to choose where backups are stored), and everything in the plan's go / no-go gates.

## Phase 11: Security, QA and store preparation

- **Security review:** [SECURITY_REVIEW.md](SECURITY_REVIEW.md) maps every control in `docs/09-security-testing.md` to code and tests, lists 10 findings (4 fixed, 2 accepted, 4 open for founder, lawyer or staging) and maps T01 to T16 to tests. No external penetration test was done.
- **Fixed here:** guest cart tokens and webhook signatures are no longer written to request logs (with a test).
- **Browser smoke tests:** `pnpm test:e2e` checks security headers, Arabic RTL and English, a cross-business access attempt, admin MFA, a direct 6 MB document upload, and that the customer web build does not ask for location on load. 7 of 7 passed locally. CI now also starts the API in Vercel mode (no Redis, timers off) and checks the cron route and the portal headers.
- **Store preparation:** [APP_STORE_PREPARATION.md](APP_STORE_PREPARATION.md): fees (Apple USD 99 a year, Google USD 25 once; founder approval), build route without a paid service, privacy answers drafted from the code, bilingual listing drafts, the submission checklist. The app configuration now has a proposed bundle ID, version numbers, the encryption answer and bilingual location wording, with background location blocked.
- **Not done:** real-device testing, load testing, icons and screenshots, account registration, and submission. Each needs the founder (and the privacy policy needs the lawyer).

## Phase 10: Vercel deployment design

Decision: [ADR-0033](adr/0033-vercel-deployment.md). Runbook: [DEPLOYMENT.md](DEPLOYMENT.md). **Nothing was deployed**, and no Vercel project or charge was created.

- **API as a Vercel function:** the same Nest app, built once per instance and reused. A start-up failure answers a plain 503 and retries on the next request.
- **Cron instead of timers and the worker:** three protected routes (every minute, every 5 minutes, hourly) run notifications, expiries, reminders, payout eligibility, account deletions, reconciliation and weekly payouts. The worker and the cron routes share the same SQL. Needs Vercel Pro.
- **No Redis:** rate limits can be counted in PostgreSQL with one atomic upsert per check, failing closed. Readiness no longer needs Redis in that mode.
- **Files never pass through a function:** business documents go straight from the browser to storage; images (4 MB at most) still use server actions under the 4.5 MB limit.
- **Small connection pools** behind Supabase's transaction pooler; migrations only over a session-mode connection (the Session pooler on Supabase Free).
- **Free-plan usage card** on the admin dashboard: database, stored files and email against the limits, amber at 80%.
- **Security headers** on the portals and the web build.
- **Tests:** 10 new integration tests (cron routes, PostgreSQL limits including concurrency, the function entry, readiness), 1 for the usage card, 2 config tests and 2 portal tests.
- **Checked in a local browser:** a 6 MB PDF went from the business portal straight to the signed upload URL and was accepted after the check; the server actions never received the file.
- **Not verified:** anything on Vercel itself (cold starts, bundle size, raw webhook bodies). These are the first staging checks in the runbook, after approval.

## Phase 9: Provider integrations in test mode

Each part is its own PR. Tests that use a fake of a provider are **mock tests**; tests against a provider's real test mode are in `*.provider.test.ts`, run with `pnpm --filter @jays/api test:providers`, and are skipped without credentials. No real-provider result is claimed without them.

### 9.3 File storage and malware scanning

Decision: [ADR-0032](adr/0032-supabase-storage-and-malware-scanning.md).

- **Storage:** Supabase adapter with one private bucket, reached only by the API. Uploads go straight from the client to Supabase, then the API checks size, real type, image shape and malware, and deletes anything that fails.
- **Downloads:** images through the API's signed URLs so the CDN caches them (images now limited to 4 MB because of Vercel's response limit); private documents and attachments through Supabase's short-lived signed URLs.
- **Malware scanning:** ClamAV adapter over clamd's protocol with no new dependency. It fails closed: when the scanner is down, uploads stay pending with a "try again" error and are never accepted unscanned. Production refuses the mock scanner and ClamAV without TLS.
- **Tests:** 12 unit and 1 integration mock tests. No real-provider test was run (no Supabase project or ClamAV yet).
- **Blocked on the founder:** where ClamAV runs (production blocker), and approval to add an image library to strip photo metadata.

### 9.2 Email and push

Decision: [ADR-0031](adr/0031-resend-email-and-fcm-push.md).

- **Email:** Resend adapter with English and Arabic templates (right to left for Arabic, escaped values, https links only). A daily and monthly budget keeps within Resend Free: non-essential email stops at 80%, the rest is kept for sign-in codes and security email, and held notifications are sent in the next window.
- **No SMS:** with Resend, sign-up and password recovery by phone are refused with a clear message.
- **Push:** devices register Firebase tokens. Each event is pushed once to every active device of a person who has push on. Dead tokens are revoked, and deleting an account removes its tokens. The Firebase HTTP v1 adapter signs its own credentials, so no Google SDK is added.
- **Tests:** 6 unit and 5 integration mock tests. 2 real-provider tests were not run, because no Resend or Firebase credentials are available.
- **Not done:** registering devices in the apps, which needs the Firebase project and a development build, and Resend bounce webhooks.

### 9.1 Stripe Connect (test mode)

Decision: [ADR-0030](adr/0030-stripe-connect-test-mode.md). The funds flow is proposed until Stripe and a lawyer confirm it for the UAE.

- **Adapter:** Stripe payment intents, refunds, transfers to connected accounts, reconciliation records and signed webhooks, over Stripe's REST API with no SDK. Live keys and live events are refused everywhere.
- **Payout accounts:** owners set up payouts with Stripe's hosted onboarding from Finance. JAYS keeps only the account id and status. Payout runs skip businesses without a ready account and keep their earnings for the next run.
- **Tests:** 9 unit and 4 integration mock tests. 2 real test-mode tests were not run, because no Stripe test key is available.
- **Not done:** the customer payment step with Stripe.js or the React Native SDK, which needs a test key to check, and dispute events.

## Phase 8: Complete application functionality

Founder decisions: [ADR-0018](adr/0018-founder-decisions-2026-11-28.md). Phase 8 ships as slices. Each slice is its own PR, merged once CI passes.

### 8.8 Policies, refunds and legal drafts (part 3: delivery and returns)

Decision: [ADR-0029](adr/0029-delivery-methods-return-policies-delivery-partner.md). The return rules stay proposed until a lawyer confirms the statutory minimums. No paid delivery provider is used.

- **Delivery methods:** each business sets standard and express fees, free-delivery thresholds and days per emirate. At checkout the customer picks a method per seller and the order keeps it.
- **Return policies:** each business sets a window of 14 to 90 days and an optional note. Admins can mark a category non-returnable. The product's "returns accepted" flag is now enforced. Every order keeps the policy it was placed under. A non-returnable item can still be returned as faulty.
- **Delivery partner:** an optional interface. By default businesses enter tracking themselves; a mock partner books test shipments locally and is refused in production. Tracking links are https only and shown to customers.
- **Screens:** `business-63` (delivery methods), `business-64` (return policy), `business-65` (ship with the partner), `customer-32` (delivery method at checkout), `customer-33` (return window and faulty option), `admin-24` (category returns), in English and Arabic.
- **Tests:** 4 new API integration tests (189 in total, all passing on a fresh database), domain and configuration tests.
- **API:** migration 0016. 1 new path (214 in total).
- **Not built:** pickup, area-level zones inside an emirate, a real courier.

### 8.8 Policies, refunds and legal drafts (part 2: legal documents)

Decision: [ADR-0028](adr/0028-legal-documents-and-acceptance-records.md). **Every document is a draft. No lawyer has reviewed any of them, and nothing is marked approved.** Publishing is refused in production (`LEGAL_REVIEW_COMPLETE = false`).

- **Documents:** twelve drafts in English and Arabic in [legal/drafts/](legal/drafts/): customer terms, merchant agreement, privacy policy, return and refund policy, appointment cancellation, home services, marketing consent, prohibited products and services, review moderation, merchant licensing requirements, authenticity and counterfeits, and promotional pricing. Unknown facts and rules are `[●]` placeholders; no licensing requirement has been invented.
- **Review documents:** the [legal review checklist](legal/LEGAL_REVIEW_CHECKLIST.md) (federal questions, the same questions for each of the seven emirates and free zones, each document, acceptance records, pricing) and the [tax review](TAX_REVIEW.md) for a UAE tax professional (what the software does and the questions to answer; no TRN assumed; VAT stays configurable).
- **Versions and records:** numbered versions per document, one published at a time, published text frozen by the database, and an append-only acceptance record (user, exact version, language, source, request id, time).
- **Customer app:** a Legal documents screen from Account, each document's text, and a home-screen banner with "accept" when a required document has a new version. Sign-up records acceptance of the published terms and privacy policy.
- **Business portal:** the onboarding agreement card links to the published merchant agreement and records the versioned acceptance; submitting for review needs it. A public page shows each document.
- **Admin portal:** a Legal page (compliance and superadmin) lists every document and version with acceptance counts, starts a new version from the latest, edits drafts and publishes them with a draft acknowledgement.
- **Screens:** `customer-29` to `customer-31` (update banner, documents, a document), `business-61` (merchant agreement) and `business-62` (public document), `admin-22` (documents) and `admin-23` (draft), in English and Arabic.
- **Tests:** 3 new API integration tests (185 in total, all passing on a fresh database) and domain tests.
- **API:** migration 0015. 10 new paths (213 in total).

### 8.8 Policies, refunds and legal drafts (part 1: booking policies)

Decision: [ADR-0027](adr/0027-booking-policies-and-component-amounts.md). The home-visit cancellation rule stays proposed until reviewed for UAE consumer protection.

- **Business portal:** each service sets a no-show refund share. Each appointment has a details page with every part of the price (service, add-ons, travel fee, VAT, refunds, commission, what the business receives) and the policy the customer accepted. Home visits get "Mark on the way" and "Mark arrived", in the calendar and on the details page.
- **Customer app:** the policy shown before payment and on the appointment now includes the no-show share and the travel-fee rule. The appointment says when the professional is on the way.
- **Rules:** travel steps move forward only, "on the way" from 3 hours before the start, and are kept in an append-only log. A late cancellation refunds the travel fee in full until travel starts. Travel-fee and delivery refunds return no commission. The processing fee shows as pending until phase 9.
- **Screens:** `business-59` (amounts and travel), `business-60` (no-show policy), `customer-28` (on the way), in English and Arabic.
- **Tests:** 4 new API integration tests (182 in total), domain tests for refunds, travel and allocation.
- **API:** migration 0014. 1 new path.
- **8.8 complete** with part 3.

### 8.7 Service discovery

Decision: [ADR-0026](adr/0026-service-discovery.md).

- **Customer app:**
  - The services home has a search box with Top rated and At home shortcuts. A search screen filters by place and 4 stars and up and sorts by relevance, popularity, rating or price.
  - The booking page shows portfolio photos, the next available time with "Show that day", add-ons with the new total and length, professional ratings and bios, and "Tell me if a time opens on this day".
  - Appointments lists waitlist entries (Book now, Leave), shows booked add-ons and offers "Book again" for past bookings.
- **Business portal:** add-ons on each service (add, edit, archive, restore), a Portfolio page and professional bios.
- **Rules:** add-on time is booked and locked like the service time. Add-ons are taxed like the service, carry commission and appear as their own invoice lines. Waitlists hold nothing. Reminders go once, 24 hours ahead, in the app and by email where allowed.
- **Limits:** search is a database `ILIKE` scan (fine for the pilot). Next available checks up to 14 days and costs one availability query per day and branch. Reminders run in the worker until the Phase 10 cron. Emails share the Resend Free daily quota.
- **Screens:** business portal add-ons, portfolio and bio (`business-56` to `business-58`); customer app search, booking with add-ons, waitlist and Book again (`customer-23` to `customer-27`). All are in English and Arabic.
- **Tests:** 9 new API integration tests (178 in total, all passing on a fresh database), 7 domain unit tests, worker and state tests.
- **API:** migration 0013. 11 new paths (202 in total).

### 8.6 Product discovery

Decision: [ADR-0023](adr/0023-product-discovery.md). The merchant terms still need wording on genuine was-prices (a legal item).

- **Customer app:**
  - The shop home has a search box, Deals and Best sellers shortcuts, working category chips and recently viewed products.
  - A search screen filters by category, brand (with counts), price, in stock, on sale and 4 stars and up, and sorts by newest, best sellers, top rated, biggest saving or price. "Show more" loads the next page.
  - Product cards show the brand, rating, a sale badge with the crossed-out price, and a heart to save the product.
  - The product page shows the rating, the sale price, the latest reviews and related products. A sold-out option offers "Notify me when available".
  - A Wishlist screen under Account. Notifications now open the product, order, appointment or ticket they are about.
- **Business portal:** each variant has an optional compare-at price, shown crossed out in the variant list.
- **Rules:** a was-price must be above the price. Ratings come only from published reviews of delivered items. "Best sellers" counts units in orders paid in the last 90 days. Back-in-stock alerts fire once, from a database trigger, whichever way stock returns. Account deletion removes wishlists and alerts.
- **Screens:** see [`docs/screenshots/phase-8/`](screenshots/phase-8/):
  - business portal: a variant with a compare-at price (`business-55`);
  - customer app: search with filters, a product on sale with reviews and related products, the wishlist and a sold-out option with "Notify me" (`customer-19` to `customer-22`).

  All are in English and Arabic.

- **API:** migration 0012. 6 new paths (191 in total).

### 8.5 Home services (D9)

Decision: [ADR-0022](adr/0022-home-services.md). Which licence each emirate requires is still a legal question; admins review the licence the business uploads.

- **Business portal:** a Home services page under Services for the licence (number, authority, expiry, uploaded document), the travel time before and after each visit, the minimum service price and coverage areas with travel fees. The owner asks for review there. Each service can be set to the venue, the customer's address, or both once approved. The calendar shows the visit address and travel fee.
- **Admin:** a Home services queue with the licence, a download link, coverage and approve, reject, suspend and reinstate. Every decision is audited and needs the version the admin saw.
- **Customer app:** a service offered both ways asks "Where". At home, the customer picks or adds an address and sees the travel fee, the areas covered and the minimum before holding a time.
- **Rules:** home visits need an approved, unexpired licence, an address in a covered area of an open emirate, and a service price at or above the minimum. The travel time widens the professional's occupied time, so the database still refuses any overlap, travel included. The travel fee is added to the price, taxed like the service and shown as its own invoice line. Rescheduling keeps the booked travel time.
- **Privacy:** account deletion now also clears the address, name and phone kept on the customer's bookings.
- **Screens:** see [`docs/screenshots/phase-8/`](screenshots/phase-8/):
  - admin: the queue and a review (`admin-20`, `admin-21`);
  - business portal: home services, a service's location and a home visit in the calendar (`business-52` to `business-54`);
  - customer app: a venue with home visits and choosing an address (`customer-17`, `customer-18`).

  All are in English and Arabic.

- **API:** migration 0011. 5 new paths (185 in total).

### 8.4 Commission, VAT, invoices and weekly payouts (D2, D3, D4, D6)

Decision: [ADR-0021](adr/0021-commission-vat-invoices-weekly-payouts.md). Rates, VAT treatment and document wording are proposed. Every document is marked as a draft until a UAE tax professional approves the tax rules, and no production tax rule is active.

- **Commission:**
  - Rules by business, category (including its subcategories) and transaction type; the most specific rule wins.
  - Worked out per line on the price before VAT, never on delivery, and snapshotted on each earning.
- **VAT:**
  - Sellers that are not VAT registered charge no VAT, and prices stay the same.
  - Admins record a seller's VAT registration and TRN, and the change is audited.
  - VAT on commission is ready but off. It cannot be switched on until JAYS has a VAT number.
- **Documents:**
  - Each payment issues the seller's invoice to the customer and JAYS's commission invoice to the seller.
  - Each refund or lost dispute issues credit notes, with VAT in proportion.
  - Documents are numbered per issuer and year, and can never be edited.
- **Where they appear:**
  - Customers see invoices on their orders and appointments.
  - Businesses have an Invoices tab.
  - Admins have a "VAT and invoices" page with a VAT report for any period.
- **Payouts:** a weekly payout run on a set weekday (Monday by default), once per week even with several servers.
- **Tests:** the occasional integration failure was traced to the reconciliation test's clock running a day ahead and expiring other tests' holds. That test now runs after the others.
- **Screens:** see [`docs/screenshots/phase-8/`](screenshots/phase-8/):
  - admin: VAT and invoices, a tax invoice and commission rules (`admin-17` to `admin-19`);
  - business portal: invoices and a commission invoice (`business-50`, `business-51`);
  - customer app: invoices on an order and a tax invoice (`customer-15`, `customer-16`).

  All are in English and Arabic, except commission rules, which is in English only.

- **API:** migration 0010. 8 new paths (180 in total).

### 8.3 Operations controls (D10, D11, D12)

Decision: [ADR-0020](adr/0020-operations-controls.md). Support hours and the 24-hour target follow D12. The Abu Dhabi pilot is proposed and not started.

- **Categories:** the D10 lists (renamed and new categories, no medical services). Admins switch a category on or off. A switched-off category hides its subcategories, products and services from customers and stops new bookings and purchases. Changes are audited.
- **Emirates:** a new Operations page lets operations admins switch an emirate on or off. When it is off, its branches are hidden, and new bookings, addresses and checkout quotes there are refused. Existing orders and appointments carry on.
- **Support:**
  - Priorities, with payment tickets starting high.
  - Escalation for payment, security and operations incidents: urgent, with a private reason and an "Escalated" queue. The procedure is in the runbook.
  - First reply time recorded.
  - Published hours (09:00–21:00 UAE time) shown in the customer app.
- **Attachments:** customers attach PDF, JPEG or PNG files (up to 5 per ticket, 10 MB each). Each file's type is checked and it is scanned for malware before anyone can open it. Only the customer and support can download files, and admin downloads are audited.
- **Screens:** see [`docs/screenshots/phase-8/`](screenshots/phase-8/): admin Operations, the escalated queue, the ticket page and category switches (`admin-13` to `admin-16`), and customer support hours and attachments (`customer-13`, `customer-14`), in English and Arabic.
- **API:** migration 0009. 7 new paths (172 in total): emirate switches, support info, and ticket attachment upload, completion and download (customer and admin).

### 8.2 Account and privacy (D14, D15)

Decision: [ADR-0019](adr/0019-account-privacy-consent-deletion.md). Consent wording, the 14-day grace period and the retention list are proposed, pending legal approval.

- **Marketing consent per channel:** email, SMS and push, chosen separately at sign-up (never pre-ticked) and in settings. An append-only history records each grant and withdrawal with its source, language and policy version.
- **Notification preferences:** order and appointment updates by email, SMS and push. The dispatcher now skips email for people who switched it off. In-app notices and security codes always send.
- **One-click unsubscribe:** signed links that work without signing in (`/v1/unsubscribe`). The customer app has a screen for them.
- **Data export** as JSON (`GET /me/export`).
- **Account deletion:**
  - Needs the password and cannot go ahead with open orders, upcoming appointments, open returns or a business membership.
  - It can be canceled during 14 days. After that the worker anonymises the account and keeps financial records.
- **Screens:** Privacy and notifications (customer app), Unsubscribe, and per-channel sign-up choices in the customer app and the business portal.
- **API:** 5 new paths (165 in total), migration 0008.

### 8.1 Customer app after-sales, branding, decisions record

- **Customer app:**
  - The order screen gains tracking, cancel before processing (full refund), returns (choose quantities and a reason), returns history, reviews of delivered items, and "Get help".
  - Appointments: a review after completion, and "Get help".
  - New screens: Help and support (list, new request prefilled from an order or appointment, conversation with replies) and Notifications (marked read on open).
  - The account screen links to both, with an unread count.
- **Branding (D1):** "JAYS" is set once in `packages/i18n/src/brand.ts`. Web titles, top bars, the customer app and the admin authenticator issuer follow it. Colors stay in `@jays/ui`.
- **ADR-0018:** records D1–D15, separating approved technical work from proposed commercial and legal terms.
- **Status:** phase 7 is marked merged.
- **Screenshots:** [`docs/screenshots/phase-8/`](screenshots/phase-8/) shows the customer app (phone size, web build) in English and Arabic. The orders and the ticket come from the API, paid through the mock provider.
- **Checks:** format, lint, typecheck and OpenAPI unchanged. 230 unit tests and 160 integration tests pass.

## Phase 7: Hardening, observability, backups and staging

Date: 2026-11-28. Branch: `claude/project-thread-qyds1l`. Merged in PR #8. Decision: [ADR-0017](adr/0017-hardening-observability-backups.md). Hosting, alerting destination, backup storage and pilot scope are not decided, so staging is ready to deploy but no pilot was started.

### Delivered

- **Observability:**
  - Token-protected `GET /v1/metrics` in Prometheus format: request counts, a latency histogram labelled by route pattern, outbox lag, stuck holds and reservations, payments needing attention, reconciliation mismatches, overdue tickets.
  - `METRICS_TOKEN` is required in production.
  - 11 alert rules and a runbook with a section for each alert.
- **Failed notifications:** admins can list events that used every attempt and queue them again, audited (`GET /admin/notifications/failed`, `POST /admin/notifications/failed/:id/retry`). The admin console Notifications page shows them in English and Arabic.
- **Backups (T12):**
  - Encrypted `pg_dump` with a checksum, and a restore that checks it and runs in one transaction.
  - A restore drill that compares every table's row count, the migrations, the ledger balance and the append-only triggers. CI runs it on every push.
- **Concurrency tests:** ship against cancel, double-submitted fulfillment steps, parallel return requests and parallel reviews. One request wins, and stock and refunds match the winner.
- **T14:** unit tests for Dubai midnight boundaries in dashboard ranges.
- **Accessibility (T11):** an axe-core audit script for both portals in English and Arabic.
- **Load:** a read load test script with a p95 target.
- **Staging:**
  - A `Dockerfile` with four targets.
  - A single-host staging compose (migrate first, mock adapters, ports bound to localhost behind TLS).
  - A CI job that builds every image, migrates, starts the stack and checks readiness and metrics.
- **Screenshots:** [`docs/screenshots/phase-7/`](screenshots/phase-7/) shows failed notifications in English and Arabic, and the result of a retry.

### Verified locally (2026-11-28)

| Command                           | Result                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`               | pass                                                                                                                       |
| `pnpm lint`                       | pass                                                                                                                       |
| `pnpm typecheck`                  | pass                                                                                                                       |
| `pnpm test`                       | pass, 228 unit tests                                                                                                       |
| `pnpm build`                      | pass                                                                                                                       |
| `pnpm openapi`                    | 160 paths; committed with the code                                                                                         |
| `pnpm test:integration`           | pass, 160 tests (22 database, 138 API against Postgres and Redis)                                                          |
| `infra/backup/drill.sh`           | pass: 69 tables match, migrations match, ledger balanced, append-only triggers present                                     |
| `node scripts/a11y/audit.mjs`     | 74 page views (business portal and admin console, English and Arabic), 0 violations of any severity                        |
| `node scripts/load/read-load.mjs` | 50 users for 30 s: 16,111 requests at 536 req/s, p95 218 ms (target 500 ms), slowest is availability at 264 ms, 0 failures |

The Docker images could not be built in this environment (no Docker daemon); CI builds and starts them.

Full regression of T01 to T16 is the API integration suite, which runs in CI on every push:

- T01 to T09: earlier phases.
- T10 and T12: phase 6 and this phase.
- T13 to T16: phases 3 to 5, plus the T14 unit tests above.

### Known limitations and follow-ups

- The load test ran on seed-sized data on one machine. Repeat it on staging with pilot-sized data.
- The customer mobile app has no accessibility audit yet. It needs a device or simulator pass with VoiceOver and TalkBack. The app also still lacks its after-sales screens (phase 6 follow-up).
- The images include development dependencies. Slimming them is an optimisation, not a blocker.
- No security scanner beyond the CI secret scan and dependency audit (for example, OWASP ZAP against staging). Run one once staging is hosted.
- Production cannot start until real payment, email/SMS, storage and malware-scanning adapters exist. Those depend on D3, D5 and D14.

### Rollback

No migration. Reverting the PR removes the metrics endpoint, the retry endpoints and the scripts. `METRICS_TOKEN` then becomes an unknown variable, which the environment schema ignores.

## Phase 6: Fulfillment, returns, reviews, support, notifications, dashboards and exports

Date: 2026-11-28. Branch: `claude/project-thread-qyds1l`. Merged in PR #7. Decision: [ADR-0016](adr/0016-fulfillment-returns-reviews-support-notifications.md). The return window (D7), support hours (D12) and email/SMS providers (D14) are assumptions until the founders decide.

### Delivered

- Migration `0007_fulfillment_reviews_support.sql`:
  - Fulfillment columns on suborders, with CHECKs (shipped needs tracking; delivered needs shipped).
  - Append-only order timeline (`merchant_order_events`).
  - Returns and return items; one open return per suborder. Refunds gain reason `return`, linked to the return.
  - Reviews (one per delivered item or completed booking), append-only replies, and reports (one open per review).
  - Support tickets and append-only messages. Only admins can write internal notes.
  - Versioned notification templates (seeded in English and Arabic), in-app notifications, and delivery records.
- Domain package: fulfillment and return transitions, the return window, per-unit return amounts, review eligibility (T10), ticket transitions, template rendering, and notification backoff.
- API (158 paths, up from 126):
  - **Merchants:** fulfil (process, ship with tracking, deliver, cancel with full refund and restock), returns (approve, reject, receive and refund), reviews (reply, report), dashboard, statement CSV.
  - **Customers:** cancel before processing, request returns, review, support tickets, notifications.
  - **Public:** product and venue reviews with averages.
  - **Admin:** dashboard, cross-merchant orders (with "stuck"), review moderation, support queue (assign, reply, internal note, resolve), notification templates and outbox health, CSV exports.
- Notification dispatcher in the API: outbox to in-app and email, at most once per recipient and channel, exponential retry, failed after 6 attempts.
- Business portal: Dashboard, Returns and Reviews tabs; the order page gains fulfilment actions and a timeline.
- Admin console: real Dashboard with open work and exports, plus Orders, Support (queue and ticket), Reviews and Notifications pages.
- Screenshots: [`docs/screenshots/phase-6/`](screenshots/phase-6/) (15 screens, English and Arabic RTL). They come from real orders paid through the mock provider, then shipped, delivered, returned, reviewed and discussed with support through the API. To place enough orders, the demo raised the demo shop's stock directly in the local database.

### Verified locally (2026-11-28)

| Command                 | Result                                                            |
| ----------------------- | ----------------------------------------------------------------- |
| `pnpm format:check`     | pass                                                              |
| `pnpm lint`             | pass                                                              |
| `pnpm typecheck`        | pass                                                              |
| `pnpm test`             | pass, 220 unit tests                                              |
| `pnpm build`            | pass                                                              |
| `pnpm openapi`          | 158 paths; committed with the code                                |
| `pnpm test:integration` | pass, 153 tests (22 database, 131 API against Postgres and Redis) |

Acceptance coverage:

- **T10:** an item can be reviewed only after delivery, and an appointment only after completion. Only the buyer can review it, and only once. Hidden reviews leave the public list and the average. Only admins with `reviews.moderate` can hide a review, with a reason, and the action is audited.
- **T12:** a failed email backs off and is retried. A replay sends no duplicate email or in-app notification. After 6 failures the event is marked failed and shows on outbox health.
- **Fulfillment:** version conflicts, shipping without tracking and invalid transitions are refused. A customer can cancel before processing, a merchant before dispatch; both restock and refund the whole suborder. Another business cannot act on a suborder (tenant isolation).
- **Returns:** only after delivery and within 14 days, never more units than were bought, and the refund settles by webhook.
- **Support:** internal notes are never shown to the customer. A ticket cannot point at someone else's order. A customer reply reopens a resolved ticket.
- **Dashboards and exports:** figures match the orders in the range. Exports are CSV with no contact details, and each one is audited. Roles without the capability get 403.

### Known limitations and follow-ups

- The customer mobile app does not yet have cancel, return, review, support or notification screens. The API and client methods are ready.
- No SMS notifications, and no real email provider (D14).
- Returns are refunded only by the merchant marking them received. Admins can refund through Finance if a merchant does not respond.
- Moderation guidelines for reviews are not written yet.

## Phase 5: Ledger, refunds, payouts and reconciliation (mock PSP)

Date: 2026-11-28. Branch: `claude/project-thread-qyds1l`. Decision: [ADR-0015](adr/0015-ledger-refunds-payouts-and-reconciliation.md). The real-provider adapter is still open, because the PSP and the merchant-of-record model are founder decisions (D3, D5). Everything else in the phase is built against the mock provider.

### Delivered

- Migration `0006_finance.sql`:
  - Effective-dated fee rules and finance settings. Fee rules are append-only.
  - Merchant earnings, which keep the commission rate captured at payment.
  - A double-entry ledger. It is append-only, idempotent per source event, and a deferred trigger refuses unbalanced transactions.
  - Refund requests, with a CHECK constraint that the approver is not the requester.
  - Disputes (one open per earning) and payout holds (one active per business).
  - Payouts, and reconciliation runs and items.
  - Refunds can never exceed the captured amount (trigger `refunds_within_capture`).
  - SQL function `mark_earnings_eligible`, shared by the API and the worker.
- Domain package: fee rule selection, commission and net, proportional refund allocation, ledger postings, the payout amount, the second-approval rule, and payment status after refunds.
- Payments: captures, late payments, refunds and payouts post to the ledger. Several partial refunds are allowed. The provider interface gains `createPayout` and `listRecords`. The mock provider records refunds and payouts and has test seams for dropped webhooks, failed payouts and tampered amounts.
- API (126 paths, up from 106):
  - Admin (`/admin/finance`): overview, fee rules, settings, payments, refund requests and decisions, earnings, disputes, holds, payouts and payout runs, reconciliation runs and finding resolution.
  - Business: `/businesses/:id/finance/{summary,earnings,ledger,payouts}`.
- Worker: marks earnings eligible every 10 minutes. The API reconciles the previous day hourly.
- Admin console Finance section with seven tabs:
  - **Overview:** balances, items needing attention, last reconciliation, versioned settings and commission rules.
  - **Payments:** payment detail with per-seller refunds.
  - **Refunds:** approvals by a second admin.
  - **Payouts:** holds and payout runs.
  - **Earnings:** opening disputes.
  - **Disputes**
  - **Reconciliation**
- Business portal Finance tab: balance owed, ready for payout, pending, on its way, paid out and commission, plus earnings, payouts and a statement. Owners and finance members see it.
- Seed data: placeholder 10 % platform commission for local use only, labelled as not founder-approved.
- Screenshots: [`docs/screenshots/phase-5/`](screenshots/phase-5/) (14 screens, English and Arabic RTL). They come from real bookings paid through the mock provider. To make some earnings eligible, the demo moved those appointments' completion ten days into the past in the local database.

### Verified locally (2026-11-28)

| Command                                | Result                                                            |
| -------------------------------------- | ----------------------------------------------------------------- |
| `pnpm format:check`                    | pass                                                              |
| `pnpm lint`                            | pass                                                              |
| `pnpm typecheck`                       | pass                                                              |
| `pnpm test`                            | pass, 211 unit tests                                              |
| `pnpm build`                           | pass (packages, API, worker, both Next.js apps)                   |
| `pnpm openapi`                         | 126 paths; committed with the code                                |
| `pnpm db:migrate` on an empty database | applied 0001 to 0006                                              |
| `pnpm test:integration`                | pass, 137 tests (22 database, 115 API against Postgres and Redis) |

Acceptance coverage:

- **T06:** a capture posts one balanced transaction even when the webhook is duplicated. Multi-seller orders split into one earning per seller, with commission on goods only. The database refuses unbalanced, edited or deleted ledger rows, and a second posting for the same source event.
- **T09:**
  - Refunds at or below the threshold go through at once, and several partial refunds are allowed.
  - More than was paid is refused by the API (422) and by a database trigger.
  - An open dispute keeps its earning out of payouts. A lost dispute after payout leaves a negative balance, which the next payout recovers.
- **T13:** an earning keeps the commission rate in force at payment after the rule changes. Rules and settings are versioned and cannot take effect in the past.
- **T15:** a lost payment webhook and a lost refund webhook are recovered by reconciliation through the normal webhook path, exactly once. A different amount is flagged and left unchanged until finance marks it handled. A day can be reconciled only once, and only after it has ended.
- **T16:** a refund above the threshold waits for a second admin. The requester cannot approve it, in the API (403) or in the database.
- Also covered: payouts settle by webhook, failed payouts return earnings and reverse the ledger, holds and suspensions skip a business, and a business sees only its own finance data. Support can refund but cannot manage rules or payouts.

### Known limitations and follow-ups

- No real PSP adapter yet (D5), and the merchant-of-record model is assumed (D3). Commission rates (D2), VAT on commission (D4) and payout timing (D6) are placeholders. See the ADR-0015 assumptions.
- Payout destinations (bank details) are not collected. The provider is assumed to hold them.
- Payouts run when an admin starts them, not on a schedule.
- Shop earnings become eligible only after delivery, which phase 6 records.
- Admins enter a business id to place a hold. A business picker would be friendlier.
- Arabic copy for this phase needs review by a native speaker before the pilot.

### Rollback

`0006_finance.sql` adds tables and functions, and a few nullable columns and widened checks on existing tables. Rolling back means deploying the previous code. Do not delete ledger rows: they are append-only by design.

## Phase 4: Services, staff, availability and booking

Date: 2026-11-27. Branch: `claude/project-thread-qyds1l`. Decision: [ADR-0014](adr/0014-services-staff-availability-and-booking.md). Detail: [implementation plan](implementation-plan.md#phase-4-services-branches-staff-availability-booking-holds).

### Delivered

- Migration `0005_services_booking.sql`:
  - Tables: branches with weekly hours and closures, services with branch links, and staff with branch and service links.
  - Staff schedules: weekly shifts and dated blocks.
  - Bookings with price and policy snapshots. An exclusion constraint stops one professional's held, confirmed or checked-in bookings from overlapping.
  - SQL function `expire_booking_holds`, shared by the API and the worker.
- API (106 paths under `/v1`, up from 81):
  - Merchant: branches, closures, services, staff, weekly shifts and blocks. Every edit is refused with `SCHEDULE_CONFLICT` if it would strand an upcoming booking.
  - Public: venue page data, and availability per day in branch time on a 15-minute grid with buffers.
  - Customer:
    - Holds are idempotent and last 10 minutes. A customer may have at most 2 open holds and book up to 60 days ahead.
    - Payment uses the mock PSP, and only a verified webhook confirms a booking.
    - Customers can list bookings, cancel under the policy snapshot and reschedule in place.
  - Merchant calendar with check-in, complete, no-show and cancel (with a version check), plus phone and walk-in bookings. Professionals see only their own appointments.
  - Admin: booking monitoring with payment-attention flags, and service suspension and reinstatement with reasons and audit.
  - Payments: refunds are requested inside the transaction and issued after commit, with partial-refund status, for orders and bookings alike.
- Worker: expires booking holds every 30 seconds.
- Business portal:
  - Calendar: a day view per branch, with actions and manual bookings.
  - Services page with branches: hours, closures, services, prices, buffers and policy.
  - Staff page: branches, services, linked member, weekly shifts, breaks and leave.
- Admin console: Services (suspend and reinstate) and Bookings.
- Customer app:
  - Venue services on the store page in services mode.
  - Booking flow: professional, day, time, hold, mock payment, and a confirmation that waits for the webhook.
  - My appointments: upcoming and past, with detail, cancel (showing the refund) and change time.
- Seed data: Lumière Salon (1 branch, 3 services, 3 staff, one linked to `staff.pro`) and Oud & Bloom (1 spa branch, 2 services, 2 staff), with weekly hours and shifts.
- Screenshots: [`docs/screenshots/phase-4/`](screenshots/phase-4/) (18 screens, English and Arabic RTL, phone and desktop).

### Verified locally (2026-11-27)

| Command                                | Result                                                            |
| -------------------------------------- | ----------------------------------------------------------------- |
| `pnpm format:check`                    | pass                                                              |
| `pnpm lint`                            | pass, 12 projects                                                 |
| `pnpm typecheck`                       | pass, 12 projects                                                 |
| `pnpm test`                            | pass, 195 unit tests                                              |
| `pnpm build`                           | pass (packages, API, worker, both Next.js apps)                   |
| `pnpm openapi`                         | 106 paths; committed with the code                                |
| `pnpm db:migrate` on an empty database | applied 0001 to 0005                                              |
| `pnpm test:integration`                | pass, 118 tests (15 database, 103 API against Postgres and Redis) |
| `pnpm db:seed`                         | seeds 2 venues; the booking flow was run end to end in the app    |

Acceptance coverage:

- **T07:** two simultaneous holds for the same professional and time produce exactly one booking. A burst of "any professional" holds never books more people than exist. A direct database insert that bypasses the API is also refused.
- **T08:**
  - Only the verified webhook confirms a booking, and a retried hold returns the same booking.
  - An expired hold frees the time and cannot be paid. A late payment is refunded in full, and a failed payment releases the time at once.
  - The hold cap and the 15-minute grid are enforced, and "any professional" goes to whoever has fewer appointments that day.
- **T09:** cancellation is refunded in full before the cutoff and at the late share after it. The customer cannot cancel once the appointment starts, and a business cancellation is always refunded in full.
- **T13 (services):** a booking keeps the price, duration and policy it was sold with after the service changes.
- **T14:** a booking just after local midnight in Dubai lands on the previous UTC day. Daylight-saving gaps and overlaps are covered in the domain tests.
- Also covered: schedule edits that would strand a booking are refused and rolled back; rescheduling keeps the original time when the new one is taken; manual bookings follow the same rules; professionals see only their own appointments; businesses and customers cannot see each other's bookings; a suspended service cannot be booked.

### Known limitations and follow-ups

- Payments use the mock provider only (D5). Booking revenue does not reach a ledger or payouts until phase 5.
- **Services go live without admin pre-approval:** once the business and its services mode are approved, services are bookable straight away, and admins can suspend them. Cancellation policies are set per service by the merchant (D7, proposed). Services are in-venue only (D9, proposed).
- **Not built yet:** merchant-side rescheduling, deposits, packages, waitlists and reminders. Reminders arrive with notifications in phase 6.
- **Shifts:** the portal edits one shift per day per professional, although the API accepts several.
- **Sign-in during booking:** signing in part-way through returns the customer to the booking page, but they have to pick the time again.
- Arabic copy for this phase needs review by a native speaker before the pilot.

### Rollback

`0005_services_booking.sql` only adds tables, a constraint on the new bookings table and functions. Rolling back means deploying the previous code; the new tables are then unused.

## Phase 3: Catalog, inventory, cart, multi-seller checkout (mock PSP)

Date: 2026-11-27. Branch: `claude/project-thread-qyds1l`. Merged in PR #4. Decision: [ADR-0013](adr/0013-catalog-inventory-checkout-and-mock-payments.md). Detail: [implementation plan](implementation-plan.md#phase-3-catalog-inventory-cart-multi-seller-checkout-mock-psp).

### Delivered

- Migration `0004_catalog_checkout.sql`: products (draft and live copies), product images, variants with stock CHECK constraints, append-only stock movements, delivery zones, carts, quotes, orders, merchant suborders, order items, reservations, payments, refunds, webhook events, idempotency keys and tax rates; SQL functions `release_order_reservations` and `expire_unpaid_orders` shared by the API and the worker.
- API (81 paths under `/v1`, up from 54):
  - Merchant products and variants, product images, submission and archive; inventory list, idempotent adjustments and movement history; delivery zones; merchant suborders.
  - Admin listing queue and detail with approve, reject, suspend and reinstate (version precondition, reasons, audit, outbox).
  - Public product search and filters (text, category, brand, store, price, availability, sort) and product detail.
  - Guest and account carts with merge after sign-in, a 15-minute server-priced quote, idempotent `POST /orders`, order history and detail.
  - Mock PSP hosted step and signed webhook endpoint with replay protection, late-payment refunds and manual-exception flags.
- Worker: expires unpaid orders and releases held stock every 30 seconds.
- Business portal: Products (list, create, edit, images, variants, submit, archive), Inventory (adjust with reason), Delivery zones and Orders.
- Admin console: Listings queue and review page.
- Customer app: product grid on the shop home and store pages, product page with variant choice and stock state, cart grouped by store, checkout with address, quote, mock payment and confirmation that waits for the webhook, and My orders.
- Seed data: 7 fictional products (5 live including partly and fully sold-out variants, 1 in review, 1 draft), delivery zones for both shops and a saved address for `customer.en`.
- Screenshots: [`docs/screenshots/phase-3/`](screenshots/phase-3/) (19 screens, English and Arabic RTL, phone and desktop).

### Verified locally (2026-11-27)

| Command                                | Result                                                          |
| -------------------------------------- | --------------------------------------------------------------- |
| `pnpm format:check`                    | pass                                                            |
| `pnpm lint`                            | pass, 12 projects                                               |
| `pnpm typecheck`                       | pass, 12 projects                                               |
| `pnpm test`                            | pass, 169 unit tests                                            |
| `pnpm build`                           | pass (packages, API, worker, both Next.js apps)                 |
| `pnpm openapi`                         | 81 paths; committed with the code                               |
| `pnpm db:migrate` on an empty database | applied 0001 to 0004                                            |
| `pnpm test:integration`                | pass, 94 tests (15 database, 79 API against Postgres and Redis) |
| `pnpm db:seed`, run twice              | idempotent                                                      |

Acceptance coverage:

- **T04:** two customers race for the last unit and exactly one order succeeds; a burst of concurrent checkouts never takes stock below zero or above what was on hand.
- **T05:** one payment for two sellers creates two suborders whose totals add up to the order total, and a duplicate checkout with the same key returns the same order.
- **T06 (mock):** failed payment releases stock; expiry releases stock and a late success is refunded; a failed refund is flagged for manual handling; duplicate and replayed webhooks change nothing; bad, missing and stale signatures are refused.
- **T13 (products):** a changed price or expired quote is refused with a fresh quote needed, and order history keeps the price and title paid even after the merchant edits the product.
- **T01 (cart):** a guest cart is merged into the account after sign-in, and the app keeps the cart across mode switches.
- Listings: unapproved products and their images are invisible, edits to live listings wait for review, suspension hides a product at once, SKUs are unique per business, foreign images are refused, and staff without the capability get 403.

### Known limitations and follow-ups

- Payments use the mock provider only (D5). Production refuses to start with it.
- Prices are treated as VAT-inclusive with half-up rounding (D4, proposed); tax invoices are not produced yet.
- No promotions, no order cancellation by customer or merchant, and no admin order monitoring yet. Fulfillment after "paid" (processing, shipped, delivered) arrives in phase 6.
- Product search is a simple text match (`ILIKE`) in both languages; a search index can follow if the catalog grows.
- The mock PSP keeps intents in memory, so restarting the API forgets unpaid local intents (they expire normally).
- Arabic copy for this phase needs review by a native speaker before the pilot.

### Rollback

`0004_catalog_checkout.sql` widens one CHECK constraint on `media.purpose` and otherwise only adds tables and functions. Rolling back means deploying the previous code; the new tables are then unused.

## Phase 2: Merchant onboarding, approval, categories, media, storefront

Date: 2026-11-27. Branch: `claude/project-thread-eooims`. Merged in PR #3. Decision: [ADR-0012](adr/0012-merchant-onboarding-storage-and-review.md). Detail: [implementation plan](implementation-plan.md#phase-2-merchant-onboarding-approval-categories-media-storefront).

### Delivered

- Migration `0003_merchant_onboarding.sql`: legal profile, address, agreement, review and suspension columns plus a version counter on `businesses`; per-mode review columns; new tables `verification_documents`, `media`, `storefronts` (draft and live copies), `categories` (one mode, at most three levels, depth set by trigger) and `brands`. The MVP category tree is seeded in English and Arabic, without medical categories (D10).
- API (54 paths under `/v1`, up from 31):
  - Merchant onboarding: legal profile, agreement acceptance, private document upload, check, download and removal, submission with a server-side checklist.
  - Storefront editing with logo and banner uploads; after approval, edits wait for review while the live copy stays public.
  - Admin review queue and detail, audited document downloads, and nine typed review actions with reasons, a version precondition, row locks, audit entries and outbox events.
  - Admin categories and brands; public categories, brands, approved stores and store images.
- Files: signed upload tickets, real type from magic bytes, size and image dimension rules, a malware scanner adapter (mock flags EICAR), refused files deleted. Local storage adapter with HMAC-signed links; production refuses the local storage and mock scanner.
- Business portal: Verification page (legal details, documents, payouts note, agreement, checklist, modes, submit or resubmit), Storefront page (both languages, logo and banner, preview, pending and rejected notices), and shared workspace tabs.
- Admin console: business review queue with status filters, business detail with legal profile, documents, submitted and live storefront, history and only the decisions the reviewer's role allows; categories and brands.
- Customer app: categories and approved stores on each mode's home, and a store page. Nothing appears before approval.
- Seed data: Noor Beauty Supply (shop), Lumière Salon (services) and Oud & Bloom (hybrid) approved and public; Saffron Skin Co. waiting in the review queue; Amber Atelier as an empty draft to try the forms. Subcategories and three fictional brands.
- Screenshots: [`docs/screenshots/phase-2/`](screenshots/phase-2/) (14 screens, English and Arabic RTL, phone and desktop).

### Verified locally (2026-11-27)

| Command                                            | Result                                                          |
| -------------------------------------------------- | --------------------------------------------------------------- |
| `pnpm format:check`                                | pass                                                            |
| `pnpm lint`                                        | pass, 12 projects                                               |
| `pnpm typecheck`                                   | pass, 12 projects                                               |
| `pnpm test`                                        | pass, 144 unit tests                                            |
| `pnpm build`                                       | pass (packages, API, worker, both Next.js apps)                 |
| `pnpm openapi`                                     | 54 paths; committed with the code                               |
| `pnpm db:migrate` on an empty database, then again | applied 0001 to 0003, then "database is up to date"             |
| `pnpm test:integration`                            | pass, 74 tests (15 database, 59 API against Postgres and Redis) |
| `pnpm db:seed`, run twice                          | idempotent; refuses `APP_ENV=production`                        |

Acceptance coverage: **T02** (a pending merchant is invisible, an approved one shows only live content, suspension hides it at once and reactivation restores it), audit entries for every review action and document read, concurrent reviewer decisions (only one wins), role boundaries for each admin action, cross-business media refused by the API and the database, and upload refusals (wrong type, infected, oversize, tampered or expired links).

### Known limitations and follow-ups

- Production storage (S3-compatible) and a real malware scanner are not implemented. Production refuses to start without them, so this blocks deployment until the hosting decision is made.
- Bank and PSP onboarding is not collected until the provider is chosen (D5). The portal says so.
- The merchant agreement text and version are placeholders (`merchant-draft-2026-11`, D13).
- Expired pending uploads are not cleaned up yet (worker job later). Documents are reviewed with the business, not one by one. A licence that expires after approval does not yet trigger reminders or suspension.
- The portals relay uploads through their own server instead of uploading straight from the browser.
- Arabic copy for this phase needs review by a native speaker before the pilot.

### Rollback

`0003_merchant_onboarding.sql` adds columns with defaults and new tables only. Rolling back means deploying the previous code; the new columns and tables are ignored by it. Uploaded files live under `STORAGE_LOCAL_DIR` locally and can be deleted with the database.

## Phase 1: Identity, roles, memberships, bilingual gateway

Date: 2026-11-27. Branch: `claude/project-thread-i0hr4p`. Merged in PR #2. Decisions: [ADR-0009](adr/0009-identity-and-sessions.md), [ADR-0010](adr/0010-authorization-and-admin-mfa.md), [ADR-0011](adr/0011-web-sessions-bff-cookies.md). Detail: [implementation plan](implementation-plan.md#phase-1-identity-roles-memberships-bilingual-gateway).

### Delivered

- Migration `0002_identity.sql` with 13 tables, the 7 emirates seeded in English and Arabic, an append-only audit log enforced by a trigger, and CHECK constraints for contact, status and permission vocabularies.
- API (31 paths under `/v1`):
  - Customer and business-user auth: register, verify, resend, login, refresh, logout and password reset.
  - Profile and addresses.
  - Memberships with accept and decline.
  - Businesses, mode activation and team management.
  - Admin auth with TOTP, admin invitations, the admin list and the audit log.
  - The emirates reference list.
- Security:
  - Argon2id passwords and HMAC'd one-time codes, with expiry, attempt lockout, resend cooldown and send limits.
  - Redis rate limits that fail closed.
  - Rotating refresh tokens with reuse detection, checked against the session on every request.
  - Default-deny business capabilities; mandatory TOTP for admins, with replay protection and encrypted secrets.
- Customer app: bilingual welcome with Shop Products / Book Services, emirate choice (manual, or suggested from location), a mode switch that persists, sign in/up, verification, password reset and account.
- Business portal: sign in/up, verification, the workspace gateway with mode cards and onboarding state, start a business, team management and invitations.
- Admin console: sign in with TOTP, invite acceptance and authenticator enrolment, admin accounts and the audit log.
- `packages/api-client` (typed client shared by all three apps), a large en/ar message catalog, and fictional seed data (`pnpm db:seed`).
- Screenshots: [`docs/screenshots/phase-1/`](screenshots/phase-1/) (21 screens, English and Arabic RTL, phone and desktop).

### Verified locally (2026-11-27)

| Command                                               | Result                                                          |
| ----------------------------------------------------- | --------------------------------------------------------------- |
| `pnpm format:check`                                   | pass                                                            |
| `pnpm lint`                                           | pass, 12 projects                                               |
| `pnpm typecheck`                                      | pass, 12 projects                                               |
| `pnpm test`                                           | pass, 126 unit tests                                            |
| `pnpm build`                                          | pass (packages, API, worker, both Next.js apps)                 |
| `pnpm openapi`, run twice                             | identical output (31 paths); committed with the code            |
| `pnpm db:migrate` on an empty `jays_test`, then again | applied 0001 and 0002, then "database is up to date"            |
| `pnpm test:integration`                               | pass, 54 tests (10 database, 44 API against Postgres and Redis) |
| `pnpm db:seed`, run twice                             | idempotent; refuses `APP_ENV=production`                        |
| `pnpm audit --prod --audit-level high`                | pass (1 moderate: `minimatch` inside Expo build tooling)        |

### Known limitations and follow-ups

- Two simultaneous refreshes with the same token sign the user out (strict reuse detection, ADR-0009). The portals and the app are built to avoid it. A short grace window is the follow-up if the pilot shows it.
- Email and SMS go only to the mock notifier. Choosing real providers and UAE sender-ID registration are founder decisions ([ADR-0007](adr/0007-founder-decisions-and-mvp-defaults.md) D14).
- The terms version is a placeholder (`draft-2026-11`, D13), and the marketing consent wording is a placeholder (D15).
- Arabic copy was written for this phase and needs review by a native speaker before the pilot.
- Platform roles other than superadmin and compliance can sign in but have no capabilities until their features arrive.
- Admin MFA recovery is re-invitation by a superadmin. A documented recovery runbook comes with phase 7.
- The Expo app is exported for web to take screenshots. Native builds (EAS) are not set up yet.

### Rollback

`0002_identity.sql` only adds tables and functions. Runners are forward-only, so rolling back means deploying the previous code and either leaving the new tables unused or dropping them in a new migration. No environment is in production yet, so locally `docker compose down -v` (or dropping the database) resets everything.

## Phase 0: Foundation

Date: 2026-11-27. Branch: `phase-0/scaffold`. Merged in PR #1.

### Delivered

- pnpm workspace with 5 apps and 6 packages, strict TypeScript 6.0, ESLint 10, Prettier, Vitest 5.
- `apps/api`: NestJS 12 with `/v1/health` and `/v1/health/ready`, request IDs, redacted structured logs, error envelope, helmet, CORS allow-list, env validation at boot, generated OpenAPI 3.1 (`apps/api/openapi.json`).
- `apps/worker`: validated env, Redis check, structured logs, graceful shutdown. No job handlers yet.
- `apps/business`, `apps/admin`: Next.js 16 foundation pages with English/Arabic and RTL from cookie or Accept-Language.
- `apps/customer`: Expo SDK 58 foundation screen using device language and RTL.
- `packages/config`: environment schema with production guards (no mock PSP, no dev switches, no committed example secrets).
- `packages/domain`: integer-fils money with explicit rounding, modes, roles, timezone helpers.
- `packages/contracts`, `packages/i18n`, `packages/ui`: error/pagination/health contracts, en/ar catalogs, design tokens with WCAG AA contrast tests.
- `packages/db`: forward-only SQL migration runner (advisory lock, per-file transaction, checksum enforcement) and `0001_extensions.sql`.
- Docker Compose (PostgreSQL 17, Redis 7, separate `jays_test` database), CI (verify, integration, security), ADRs 0001–0008.

### Verified locally (2026-11-27)

| Command                                                    | Result                                                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`                                        | pass                                                                                                                      |
| `pnpm lint`                                                | pass, 11 projects                                                                                                         |
| `pnpm typecheck`                                           | pass, 11 projects                                                                                                         |
| `pnpm test`                                                | pass, 74 unit tests                                                                                                       |
| `pnpm build`                                               | pass (packages, API, worker, both Next.js apps)                                                                           |
| `pnpm openapi:check`                                       | pass                                                                                                                      |
| `pnpm db:migrate` on empty `jays_test`, then again         | applied 0001, then "database is up to date"                                                                               |
| `pnpm test:integration`                                    | pass, 6 tests (extensions, idempotency, exclusion constraint, runner safety, API readiness against real Postgres + Redis) |
| `curl localhost:3000/v1/health/ready` with the API running | `200 {"status":"ready","checks":{"database":"up","redis":"up"}}`                                                          |

### Not in this phase

- Seed data: there are no domain tables yet; seeds start in phase 1.
- Screenshots: the web and mobile foundation pages show only the surface name and a "features arrive in later phases" notice; real screens and screenshots start in phase 1.
- The Expo app is type-checked, linted and unit-tested in CI but not built into a binary (EAS builds come with the first real screens).

### Rollback

Phase 0 adds no domain tables. `0001_extensions.sql` only creates extensions; dropping the local database or `docker compose down -v` resets everything.
