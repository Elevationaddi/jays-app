# JAYS market readiness audit

30 November 2026. Scope: functionality, backend, infrastructure, payments, security, operations and launch readiness. **Out of scope:** UX/UI, branding and visual design (handled separately through Claude Design).

Method: the latest `main` (32 merged pull requests, phases 0 to 15 and the five-platform rebuild) was inspected directly. Earlier reports were treated as claims to verify, not as evidence. Every check below says how it was verified. Simulated payments are never reported as real.

Companion documents:

| Document                                                             | Contents                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------ |
| [FEATURE_COMPLETION_MATRIX.csv](FEATURE_COMPLETION_MATRIX.csv)       | 164 features with status, gaps, priority and effort    |
| [PRODUCTION_BLOCKERS.md](PRODUCTION_BLOCKERS.md)                     | The 12 blockers and the minimum exceptions             |
| [REMAINING_DEVELOPMENT_ROADMAP.md](REMAINING_DEVELOPMENT_ROADMAP.md) | P0 to P3 tasks with acceptance criteria                |
| [FOUNDER_ACTIONS.md](FOUNDER_ACTIONS.md)                             | Only what needs the founder                            |
| [PAYMENT_READINESS.md](PAYMENT_READINESS.md)                         | Payments, payouts, providers, fees                     |
| [INFRASTRUCTURE_READINESS.md](INFRASTRUCTURE_READINESS.md)           | Hosting, database, storage, jobs, backups, DR          |
| [SECURITY_READINESS.md](SECURITY_READINESS.md)                       | Control-by-control review; malware scanner options     |
| [OPERATIONAL_READINESS.md](OPERATIONAL_READINESS.md)                 | Legal, tax, regulatory and operations                  |
| [LAUNCH_READINESS_CHECKLIST.md](LAUNCH_READINESS_CHECKLIST.md)       | Gates for staging, pilot, public launch and the stores |

---

## Executive summary: direct answers

1. **Is JAYS currently a fully functional application?** No. It is a functionally broad and well-tested application **running on simulated payments, with no production infrastructure**. 66 of 164 audited features are fully functional and verified locally; 32 are implemented but not fully tested; 19 work only with simulated money; 12 are missing; 11 are partial; 24 are blocked by infrastructure, external integrations, legal requirements or founder approval.
2. **Is JAYS ready to accept real customers?** No. There is no production database, no payment provider, no malware scanner host and no email, and the legal documents are drafts.
3. **Can real businesses independently sell products and accept bookings?** No. In production every upload is refused because no scanner host exists, so a business cannot submit its trade licence and cannot be approved. Businesses also cannot verify their account or recover a password without support, and they cannot be paid.
4. **Can customers make real payments?** No. All payments are simulated (`PSP_PROVIDER=mock`), and production correctly refuses the simulator.
5. **Can businesses receive real payouts?** No. Payouts are simulated records.
6. **Is the application secure enough for commercial operations?** Not yet. The code controls are strong (Argon2id, mandatory admin TOTP, refresh-token reuse detection, tenant isolation verified, append-only ledger and audit log, no known dependency vulnerabilities), but malware scanning has no host, monitoring is not running, backups are off, no dynamic scan or penetration test has been done, and the repository is public.
7. **Is the infrastructure suitable for permanent production use?** No. Vercel is suitable for hosting. Render Free PostgreSQL expires after 30 days and has no backups, so it is suitable for private staging only. Nothing has been deployed yet.
8. **What functionality is still missing?** Real payments, payouts, refunds and disputes; email delivery; push notifications; a production scanner; monitoring and alerting; a processing-fee ledger account; change password and active sessions; business portal password recovery; business waitlist view; low-stock alerts; featured curation; a security incident register; native mobile builds, crash handling and real-device testing. Full list in the matrix.
9. **What exists but has not been tested properly?** Everything on Vercel and Render (never deployed), Vercel Blob storage, Sharp on Vercel, PostgreSQL rate limits on Vercel, the real ClamAV engine (only a fake clamd in tests), the Stripe adapter (never run with keys), the customer app on real devices, Arabic with screen readers, and anything under real load.
10. **What features are currently simulated?** Card payments, payment outcomes, refunds to cards, disputes and chargebacks (manual records), merchant payout accounts (KYC), payouts, reconciliation (against simulated events), and earnings statements.
11. **What can you complete independently?** About 25 to 35 developer-days: the alert cron, incident register, low-stock alerts, invite links, native build pipeline, crash handling, browser and ClamAV tests in CI, image delivery change, fraud signals, business-owner 2FA, load and security test scripts, and the code for the scanner spike.
12. **What decisions or credentials do you genuinely need from me?** Staging authorization and Spend Management; a payment provider; an email sender; a paid production database; approval of the scanner option; who bears processing fees; repository visibility; RTO/RPO; the backup repository and keys; a domain; store accounts and test devices; and a lawyer, a tax adviser and an accountant. See [FOUNDER_ACTIONS.md](FOUNDER_ACTIONS.md).
13. **Can JAYS become commercially operational using only the five approved platforms?** No. Payments and email cannot be provided by Claude, ChatGPT, Vercel, GitHub or Render, and a production database needs a paid Render plan.
14. **What minimum exceptions are unavoidable?** (a) one regulated payment provider; (b) one transactional email sender (avoidable only for a small invited pilot where support issues every code); (c) a paid Render PostgreSQL plan (Render is approved, but only free); (d) for the scanner, either Vercel Sandbox usage on the existing Vercel plan (if a spike proves it) or a paid Render instance; (e) for store publication, Apple Developer and Google Play accounts.
15. **What additional costs are unavoidable?** Recurring: a paid Render database (price **unverified**; check Render's pricing page), and either Vercel Sandbox usage or a paid Render instance for scanning. Transaction-based: payment provider fees (indicatively 2.5% to 3.5% plus a fixed amount per card payment in the UAE, **unverified**) and email sending beyond any free allowance. One-time or annual: Google Play US$25 once and Apple Developer US$99 a year. Professional fees: lawyer, tax adviser, accountant, optional penetration test.
16. **What is the estimated development effort before launch?** About 35 to 55 developer-days to an invited Abu Dhabi pilot (most of it the payment provider integration), plus 15 to 25 days to a public UAE launch. Provider review and professional sign-offs take calendar time in parallel and are usually the longer path.
17. **What is the shortest realistic path to market-ready?** Authorize private staging now; in parallel choose the payment provider and start its platform review, appoint the lawyer and tax adviser, and approve the scanner spike; then provision the paid database, integrate the provider, switch on backups and alerts, and run a recorded test-mode pilot rehearsal on staging before inviting real businesses.
18. **Exact steps before the Abu Dhabi pilot:** Gate 2 in [LAUNCH_READINESS_CHECKLIST.md](LAUNCH_READINESS_CHECKLIST.md): production database with backups; scanner in production; payment provider integrated and tested; processing fees in the ledger; lawyer and tax adviser sign-offs; data residency position; backups on with a restore proven; alerting running; support rota (also issuing sign-up codes if email is not approved); pilot list approved; real-device test or web-only pilot; founder go-ahead.
19. **Exact steps before a public UAE launch:** everything in step 18, plus email delivery, a push decision, native builds and store approval, a staging load test, an external penetration test, fraud signals, the remaining P1 functions, and a review of pilot results.
20. **What would prevent you from declaring the application production-ready?** Any open item in [PRODUCTION_BLOCKERS.md](PRODUCTION_BLOCKERS.md): simulated payments, no production database, no scanner host, no email, draft legal documents, unapproved tax rules, an unreviewed data location, backups off, no monitoring, and no run on the real platforms.

---

## 1. What was verified, and how (30 November 2026)

| Check                                                              | Result                                                                                                    |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Format, lint, type check, build, OpenAPI drift                     | Passed locally                                                                                            |
| Unit tests                                                         | 370 passed locally                                                                                        |
| Migrations on an empty database, re-run                            | 23 applied; re-run is a no-op                                                                             |
| Integration tests (PostgreSQL 16 + Redis)                          | 261 passed locally (22 database, 239 API) before the fix; the new regression test also passes             |
| HTTP journeys against a running API (`scripts/audit/journeys.mjs`) | 13 of 13 passed, all payments simulated                                                                   |
| Browser smoke tests (Playwright, `tests/e2e/smoke.mjs`)            | 6 of 6 passed locally                                                                                     |
| Seed data                                                          | Applied                                                                                                   |
| Encrypted backup restore drill (age)                               | Passed locally                                                                                            |
| Customer web build (`expo export`)                                 | Built locally                                                                                             |
| Read load test (20 users, 20 s, local, tiny dataset)               | 436 requests/s, p95 103 ms, 0 failures. **Indicative only**: one local process, not Vercel or Render      |
| Dependency audit                                                   | No known vulnerabilities (all and production)                                                             |
| No-email mode (`NOTIFY_PROVIDER=none`)                             | Registration and reset answer `delivery: "assisted"`; codes expire in 10 minutes                          |
| Real ClamAV engine                                                 | **Not performed**: the signature download was blocked in the audit environment; CI tests use a fake clamd |
| Vercel account check (read only)                                   | No JAYS project exists: nothing has been deployed                                                         |
| Repository visibility                                              | Public                                                                                                    |

**Defect found and fixed:** `GET /v1/services` without a search term returned HTTP 500 (`ORDER BY position 0 is not in select list`), because the default relevance sort put a bare `0` into `ORDER BY`. Service category pages and "all services" in the customer app were broken. Every existing test passed a search term, so it was never caught. Fixed in `apps/api/src/booking/service-discovery.service.ts` with a regression test (it fails without the fix).

### End-to-end test status by category

Legend: **L** passed locally, **CI** passed in CI, **S** passed on private staging, **R** passed with a real provider, **D** passed on a physical device. "—" means not performed.

| Test area                             | L   | CI  | S   | R   | D   | Notes                                                               |
| ------------------------------------- | --- | --- | --- | --- | --- | ------------------------------------------------------------------- |
| Unit tests                            | ✓   | ✓   | —   | —   | —   | 370                                                                 |
| Integration tests                     | ✓   | ✓   | —   | —   | —   | 261 (+1 regression)                                                 |
| API tests (HTTP journeys)             | ✓   | —   | —   | —   | —   | 13 journeys; not yet in CI                                          |
| Database tests (migrations, triggers) | ✓   | ✓   | —   | —   | —   |                                                                     |
| Browser tests                         | ✓   | —   | —   | —   | —   | Not in CI                                                           |
| Authentication                        | ✓   | ✓   | —   | —   | —   | Email delivery not real (blocked: email approval)                   |
| Permissions and admin MFA             | ✓   | ✓   | —   | —   | —   |                                                                     |
| Cross-business data isolation         | ✓   | ✓   | —   | —   | —   |                                                                     |
| Inventory overselling prevention      | ✓   | ✓   | —   | —   | —   | Concurrent requests on PostgreSQL                                   |
| Double-booking prevention             | ✓   | ✓   | —   | —   | —   | Exclusion constraint; concurrent holds: one 201, one 409            |
| Checkout                              | ✓   | ✓   | —   | —   | —   | Simulated payment                                                   |
| Booking                               | ✓   | ✓   | —   | —   | —   | Simulated payment                                                   |
| Promotion codes                       | ✓   | ✓   | —   | —   | —   |                                                                     |
| Refunds                               | ✓   | ✓   | —   | —   | —   | Simulated: **blocked by provider approval** for real                |
| Commission                            | ✓   | ✓   | —   | —   | —   |                                                                     |
| Financial reconciliation              | ✓   | ✓   | —   | —   | —   | Against simulated events: **blocked by provider approval** for real |
| Notifications                         | ✓   | ✓   | —   | —   | —   | In-app only; email and push **blocked by approvals**                |
| Backup restoration                    | ✓   | ✓   | —   | —   | —   | Scratch database; production **blocked** (no database, backups off) |
| Security testing                      | ✓   | ✓   | —   | —   | —   | Static and automated only; no dynamic scan or penetration test      |
| Performance testing                   | ✓   | —   | —   | —   | —   | Local read test only; write concurrency in integration tests        |
| Arabic and English                    | ✓   | ✓   | —   | —   | —   | RTL checked in browser; no screen reader, no device                 |
| Malware scanning (real ClamAV)        | —   | —   | —   | —   | —   | Protocol tested with a fake clamd; **blocked by infrastructure**    |
| Mobile app on iOS and Android         | —   | —   | —   | —   | —   | No native build exists; **not performed**                           |
| Stripe adapter                        | —   | —   | —   | —   | —   | **Blocked by credentials and approval**                             |

No test was performed on staging, with a real provider or on a physical device. None failed after the fix.

## 2. Customer application

Customers can, with simulated payments and support-issued codes, complete every main journey without manual database changes: browse both modes, search and filter, save products and venues, build a multi-business cart, apply a business-funded code, check out, track an order, cancel, return, get a refund, review, book with staff, add-ons and home visits, reschedule, cancel, join a waitlist, rebook, raise a ticket, export data and delete the account.

What stops them from doing this for real, **without an administrator**: verification and password recovery need support (no email), payments are simulated, and confirmations and reminders appear only inside the app. Missing account functions: change password and session list (being built in the companion brief). Recently viewed products are kept in memory only and are lost when the app restarts.

## 3. Business portal

All three business types work in one account: products, services, or both, with a workspace switch, separate inventory and booking operations, and finance figures across both modes. Team roles (owner, manager, fulfilment, scheduler, finance, professional) are enforced.

What prevents independent operation: document, logo, product image and portfolio uploads are refused in production (no scanner host), so onboarding cannot complete; payout account onboarding and payouts are simulated; there is no portal password recovery link, no waitlist view, and no low-stock alert beyond the dashboard list; inviting a team member needs that person to already have a verified account.

## 4. Admin console

Administrators can manage customers (search, restrict, reinstate, issue codes), businesses and documents, verification and suspension, product and service moderation, categories and brands, orders and appointments, returns and refunds (with dual approval above a threshold), manual disputes and holds, reviews, support, campaigns and promotion moderation, commission rules and per-business overrides, earnings, payout runs, reconciliation, tax settings and documents (gated), legal versions, emirates and categories, home-service eligibility, pilot enrolment, admins with seven fixed roles, the audit log and dashboards.

Missing from the console: featured businesses and products (being built in the companion brief), a security incident register, real dispute handling from a provider, and a home-page content editor beyond campaigns. No routine operation was found that requires a developer to edit the database; the exceptions are switching backups on, setting environment flags such as `LEGAL_REVIEW_COMPLETE` and `TAX_RULES_APPROVED`, and rotating secrets, which are deliberately outside the console.

## 5. Commercial model and financial calculations

| Rule or calculation                             | Finding                                                                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Free registration, no subscription              | Built (no subscription code exists)                                                                                     |
| 10% standard commission, configurable overrides | Built: fee rules by mode, category, business; append-only with reason; rate snapshotted per transaction                 |
| 0% for approved pilot businesses' first 30 days | Built: applied at capture, never retroactive; tested                                                                    |
| Automatic transition to 10%                     | Built: based on the promotion end date                                                                                  |
| Expiry reminders 7 days and 1 day before        | Built: once each, however often the job runs; **in-app only**                                                           |
| Weekly payouts, 7-day eligibility               | Built: **simulated**                                                                                                    |
| Delivery and travel fees recorded separately    | Built: separate columns and lines                                                                                       |
| No commission on itemised travel fees           | Built: commission base excludes VAT, delivery and travel                                                                |
| Configurable tax treatment                      | Built: per-merchant registration, platform setting; **gated** until a tax adviser approves                              |
| Product transactions                            | Verified end to end with two businesses: one payment, one sub-order each, VAT and commission per line                   |
| Service transactions                            | Verified: price after discount, add-ons and travel fee separate                                                         |
| Discounts (compare-at and codes)                | Built: code discount shared across that business's lines; commission and VAT on the discounted price (proposed default) |
| Platform-funded promotions                      | **Not built** (needs tax adviser and ledger design)                                                                     |
| Merchant-funded promotions                      | Built                                                                                                                   |
| Partial and full refunds                        | Built and tested (simulated money); commission refunded proportionally                                                  |
| Cancellation fees                               | Built as the retained share of a prepaid booking after the free window                                                  |
| No-show fees                                    | Built as the retained share of a prepaid booking; no charge after the visit (prepaid only)                              |
| Payment processing fees                         | **Not modelled** (no ledger account) — PB-12                                                                            |
| Merchant earnings                               | Built: gross, commission base, commission, VAT on commission, refunds                                                   |
| Disputes                                        | Manual records with payout holds; no provider feed                                                                      |
| Payout eligibility and holds                    | Built and tested                                                                                                        |
| Negative merchant balances                      | Built: payout capped by the ledger balance; carried forward                                                             |
| Reconciliation                                  | Built against the simulated provider                                                                                    |
| Ledger integrity                                | Strong: double entry, balanced-entry trigger, append-only; the restore drill re-checks both                             |
| Financial reporting                             | Merchant statements, admin overview, exports, VAT report (gated)                                                        |

**Conclusion:** the financial engine is sound for testing and is designed for a real provider, but it is **limited to simulated transactions** today and needs the processing-fee account and real settlement reconciliation before it is commercially usable. No live financial function was activated.

## 6. Notifications and communication

| Notification                | Reaches the user today?                        | Channel                                    |
| --------------------------- | ---------------------------------------------- | ------------------------------------------ |
| Account verification        | **No** (support issues the code)               | None; local mock prints to the log         |
| Password recovery           | **No** (support issues the code)               | None                                       |
| Order confirmation          | In the app only                                | In-app inbox                               |
| Booking confirmation        | In the app only                                | In-app inbox                               |
| Appointment reminders       | Only if the customer opens the app             | In-app inbox                               |
| Delivery updates            | In the app only                                | In-app inbox                               |
| Refund notices              | In the app only                                | In-app inbox                               |
| Merchant notices            | In the portal only                             | Business portal Alerts                     |
| Support replies             | In the app or portal only                      | In-app                                     |
| Security alerts             | In the app only (no out-of-band alert)         | In-app                                     |
| Commission expiry reminders | In the portal only                             | Business portal Alerts                     |
| In-app notifications        | **Yes**, verified locally (10 in a journey)    | Database outbox, drained every few seconds |
| Mobile push                 | **No** (Firebase not authorized)               | —                                          |
| Email                       | **No** (no provider authorized)                | —                                          |
| SMS                         | **No** (not authorized; phone sign-up refused) | —                                          |

Only in-app notifications genuinely operate on the approved platforms. Email (for verification, recovery, confirmations and security alerts) needs an approved sender. Push needs an approved push service. In-app notifications are not a substitute for either: a customer with the app closed receives nothing.

## 7. Performance and scalability

**Assumptions** (stated, not measured): 40% of customers active each month, 0.75 orders and 0.75 bookings per active customer per month; about 4 notifications per order or booking; product businesses list 40 products with 3 images of about 300 KB after Sharp; each business uploads 3 documents of about 1.5 MB; about 60 API requests per customer session and 4 sessions per active customer per month; the Vercel cron alone makes about 52,500 invocations a month (every minute, every 5 minutes, hourly). Peak concurrency is about 5% of daily orders in the busiest 15 minutes. No figure below is a measured result on Vercel or Render.

| Scenario                     | Database  | Files   | API requests / month | Orders + bookings / month | Peak concurrent checkouts or holds | Notifications / month | Free-plan position                                                                                           | Main bottlenecks                                                                                  |
| ---------------------------- | --------- | ------- | -------------------- | ------------------------- | ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 50 businesses, 500 customers | ~0.3 GB   | ~2 GB   | ~0.1 M               | ~300                      | 1-3                                | ~1,200                | Fits Render Free in size, but Render Free is **not allowed for production** (expiry, no backups)             | None technical; production database and scanner are the blockers                                  |
| 100 / 1,000                  | ~0.5 GB   | ~4 GB   | ~0.15 M              | ~600                      | 2-5                                | ~2,400                | Same                                                                                                         | Same                                                                                              |
| 500 / 10,000                 | ~2-4 GB   | ~20 GB  | ~1-1.5 M             | ~6,000                    | 10-20                              | ~24,000               | **Exceeds Render Free's 1 GB**; Vercel usage likely still near the Pro credit                                | Image delivery through the function; database connections from many function instances            |
| 1,000 / 50,000               | ~8-12 GB  | ~40 GB  | ~5-8 M               | ~30,000                   | 40-60                              | ~120,000              | Needs a mid-size paid database; Vercel usage beyond the included credit (billed, capped by Spend Management) | Search on large catalogs (needs index tuning), connection limits, image bandwidth, support volume |
| 5,000 / 100,000              | ~20-30 GB | ~200 GB | ~10-16 M             | ~60,000                   | 80-120                             | ~250,000              | Well beyond free allowances on every platform                                                                | Database size and IOPS, possibly a read replica; Blob storage and bandwidth; reporting queries    |

- **Background jobs:** the outbox sends up to 500 notifications per minute run (about 720,000 a day), enough for every scenario. Payout and reconciliation runs are daily or weekly and small.
- **Booking and checkout concurrency:** both use row locks and an exclusion constraint inside one database, which is correct at every scenario; the database's write capacity is the limit, not the code.
- **When free infrastructure stops being enough:** for production, immediately, because Render Free cannot hold production data. For staging, Render Free's 1 GB lasts until roughly the 500-business demo size.
- **Costs:** a paid database is the main fixed cost from the first real customer. Vercel usage grows with requests and image traffic; at 1,000+ businesses it will exceed the included Pro credit. Exact prices were not verified in this audit; see [INFRASTRUCTURE_READINESS.md](INFRASTRUCTURE_READINESS.md).
- **Not claimed:** unlimited scalability. A staging load test is required before each growth step.

## 8. Mobile application

| Check                             | Finding                                                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Native builds exist               | **No.** Expo project only; no `ios`/`android` folders, no build configuration, no build ever produced                            |
| Both platforms build successfully | **Not performed** (no Xcode or Android toolchain in the audit environment; no build pipeline)                                    |
| Every customer feature on mobile  | The same React Native code serves mobile and web; the web build was exported successfully                                        |
| Mobile checkout and booking       | Same code as web; simulated payments; not tested on a device                                                                     |
| Account verification              | Assisted codes only                                                                                                              |
| Notifications                     | In-app only; push registration code exists but the provider is inactive                                                          |
| Deep links                        | Provisional `jays://` scheme for orders, appointments, unsubscribe and the card page; no universal or app links (needs a domain) |
| Session security                  | Refresh token in Expo SecureStore (Keychain/Keystore) on phones                                                                  |
| Account deletion                  | Available in the app; verified through the API                                                                                   |
| Permissions                       | Location when in use only (background location blocked), notifications; texts provisional                                        |
| Real-device testing               | **Not performed**                                                                                                                |
| Crash handling                    | **None**: no error boundary, no crash reporting                                                                                  |
| Poor connectivity                 | Offline message on start; saved session kept when offline; not systematic across screens                                         |
| Safe updates                      | No release pipeline, versioning policy or staged rollout                                                                         |

**Store publication requirements:** Apple Developer Program and Google Play Console accounts (outside the five platforms, founder approval); release builds signed (can be produced on GitHub Actions, free for this public repository); final name, bundle identifier and assets (design track); privacy policy URL and data labels; reviewer demo account; real payments or no payment step at review time; Apple Pay merchant identifier if offered.

## 9. Readiness scores

**Scoring method.** Each area is scored out of 100 from five parts: code complete (30), automated and local end-to-end tests (20), real integrations verified (20), production infrastructure available (15), required approvals obtained (15). **Any open P0 blocker makes the status "Not ready", whatever the score.** No overall percentage is given, because an average would hide the blockers.

| Area                    | Code | Tests | Real integ. | Prod infra | Approvals | Score | Status                               |
| ----------------------- | ---- | ----- | ----------- | ---------- | --------- | ----- | ------------------------------------ |
| Customer functionality  | 26   | 16    | 4           | 3          | 3         | 52    | Not ready (email, payments)          |
| Product marketplace     | 27   | 17    | 0           | 3          | 3         | 50    | Not ready (payments, images)         |
| Service marketplace     | 27   | 16    | 0           | 3          | 3         | 49    | Not ready (payments, images)         |
| Business portal         | 25   | 15    | 0           | 0          | 3         | 43    | Not ready (uploads, payouts)         |
| Admin console           | 26   | 15    | 5           | 3          | 5         | 54    | Not ready (depends on the above)     |
| Backend functionality   | 27   | 17    | 5           | 3          | 5         | 57    | Not ready (never deployed)           |
| Database reliability    | 25   | 16    | 0           | 0          | 5         | 46    | Not ready (no production database)   |
| Payment processing      | 22   | 14    | 0           | 0          | 0         | 36    | Not ready (simulated)                |
| Merchant payouts        | 20   | 12    | 0           | 0          | 0         | 32    | Not ready (simulated)                |
| Notifications           | 15   | 14    | 4           | 5          | 0         | 38    | Not ready (in-app only)              |
| Security                | 26   | 15    | 5           | 3          | 3         | 52    | Not ready (scanner, monitoring)      |
| Infrastructure          | 18   | 10    | 0           | 5          | 5         | 38    | Not ready (no production database)   |
| Scalability             | 18   | 6     | 0           | 5          | 5         | 34    | Not ready (no staging load test)     |
| Mobile application      | 18   | 8     | 0           | 0          | 0         | 26    | Not ready (no native build)          |
| Operational readiness   | 12   | 5     | 0           | 3          | 0         | 20    | Not ready                            |
| Legal readiness         | 12   | 5     | 0           | 0          | 0         | 17    | Not ready (drafts only)              |
| Tax readiness           | 18   | 8     | 0           | 0          | 0         | 26    | Not ready (no adviser)               |
| Private staging         | 28   | 17    | 0           | 12         | 10        | 67    | **Ready to deploy once authorized**  |
| Commercial pilot        | —    | —     | —           | —          | —         | —     | Not ready: blocked by PB-01 to PB-10 |
| Production launch       | —    | —     | —           | —          | —         | —     | Not ready                            |
| App Store publication   | 10   | 3     | 0           | 0          | 0         | 13    | Not ready                            |
| Google Play publication | 10   | 3     | 0           | 0          | 0         | 13    | Not ready                            |

## 10. Documentation drift found

- `docs/SECURITY_REVIEW.md` still describes Stripe hosted card entry, Supabase TLS and Supabase Mumbai residency as current; `docs/FOUNDER_DECISIONS.md` rows D5, D14 and H2 still show Stripe, Resend/Firebase and Supabase as active decisions although its Superseded section replaces them. The companion five-platform brief is correcting both.
- The 29 November report says ClamAV runs "locally and in CI". CI tests the scanner protocol against a fake clamd; the real engine does not run in CI (roadmap P1-10).
- The 29 November report's screen count marks 92 screens "implemented"; this audit's feature-level view shows that many implemented screens depend on simulated payments, assisted codes or blocked uploads in production.
