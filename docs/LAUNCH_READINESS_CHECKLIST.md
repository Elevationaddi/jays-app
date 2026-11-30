# Launch readiness checklist

Market readiness audit, 30 November 2026. A box is ticked only with evidence (a merged PR, a recorded test run, or a named person's sign-off). The older [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) stays as the history of the staging items; this checklist is the audit's gate list for the pilot and the public launch.

## Gate 1: private staging (fictional data, simulated payments)

- [x] Lint, type check, unit tests (370), build and OpenAPI drift pass locally (30 Nov) and in CI
- [x] Migrations apply to an empty database and re-run as a no-op; 261 integration tests pass locally (30 Nov) and in CI
- [x] Local HTTP journeys pass: register, verify, recover, shop from two businesses, pay (simulated), fulfil, return and refund, book, reschedule, cancel and refund, double-booking refusal, in-app inbox, admin reconciliation and payout run, account deletion (`scripts/audit/journeys.mjs`, 13 of 13, 30 Nov)
- [x] Browser smoke checks pass locally (6 of 6, 30 Nov)
- [x] Encrypted backup restore drill passes locally (30 Nov) and in CI
- [x] Service browsing without a search term fixed (this PR)
- [ ] Founder authorizes staging and sets Vercel Spend Management
- [ ] Staging deployed; setup guide step 10 checks recorded with screenshots
- [ ] Raw webhook body, cron secret, Blob signed URLs, Sharp and PostgreSQL rate limits confirmed on Vercel
- [ ] OWASP ZAP baseline scan run against staging

## Gate 2: invited Abu Dhabi pilot (real businesses, real money)

Blockers (all must be ticked):

- [ ] Production database on a paid plan with backups, in the region approved by the lawyer (PB-03, PB-08)
- [ ] Malware scanner running in production; EICAR refused and real documents accepted (PB-04)
- [ ] Regulated payment provider approved, integrated and passing a recorded test-mode run on staging (PB-01, PB-02)
- [ ] Processing fees in the ledger and reconciliation (PB-12)
- [ ] Lawyer approves terms, privacy policy, merchant agreement and policies; `LEGAL_REVIEW_COMPLETE=true` (PB-06)
- [ ] Tax adviser approves VAT rules and invoices; JAYS TRN status confirmed; `TAX_RULES_APPROVED=true` (PB-07)
- [ ] Daily encrypted backups on; one restore from a downloaded copy; offline copy; RTO and RPO agreed (PB-09)
- [ ] Alert cron running; incident owner named (PB-10)

Operations:

- [ ] Support rota 9 AM to 9 PM staffed (and issuing sign-up codes if email is not approved)
- [ ] Merchant training guide sent
- [ ] Founder approves the pilot business list; pilot promotion recorded for each
- [ ] Founder approves the visual design and branding (handled separately through Claude Design)
- [ ] Real-device test pass on iOS and Android recorded, or the pilot runs on the customer web build only
- [ ] Founder gives the pilot go-ahead

## Gate 3: public UAE launch

- [ ] Transactional email approved and working: self-service verification, recovery and confirmations (PB-05)
- [ ] Push notifications decided (approved and working, or documented as not offered)
- [ ] Native builds produced by CI; store accounts approved; store listings, privacy labels and review notes complete
- [ ] Load test on staging at the expected launch volume, with zero oversells and double bookings
- [ ] External penetration test (recommended) with no high findings open
- [ ] Fraud signals and review queue live
- [ ] Featured curation, waitlist view, change password and sessions merged
- [ ] Pilot results reviewed against PILOT_PLAN.md targets
- [ ] Founder gives the public launch go-ahead

## App Store and Google Play

- [ ] Apple Developer Program and Google Play Console accounts (outside the five platforms; founder approval)
- [ ] Final app name, bundle identifier (`ae.jays.customer` is provisional), icons and screenshots (design track)
- [ ] Release builds signed; Android App Bundle; iOS archive
- [ ] Privacy policy URL, data-collection labels (see APP_STORE_PREPARATION.md), account deletion in app (built)
- [ ] Demo account and reviewer notes; payments must be real or the payment step hidden for review
- [ ] Apple Pay merchant identifier if Apple Pay is offered
- [ ] Location and notification permission texts checked on devices
