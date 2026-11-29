# Consolidated report: development, screen audit and design handoff

28 November 2026, updated 29 November 2026 for the founder's decisions of that day (see the update at the end). Answers the founder's revised brief of 28 November. Every "tested" below names how; mock tests and real-provider tests are kept apart, and nothing untested is reported as passed.

## 1. Summary

- **All 95 screens audited** in English and Arabic. Six broken or incomplete workflows were fixed, including the business gateway button that could not open a workspace and the missing Manage Products / Manage Services separation.
- **Independent development finished** except where a founder account is needed: push registration on phones, leaving a business, admin suspension, log redaction, webhook security tests, dependency advisories, phone layouts, Arabic fixes.
- **Design handoff delivered** in `docs/design-handoff/`: 15-section specification, a specification for each of the 95 screens, inventory CSV, 186 screenshots, a 15-diagram storyboard PDF, the Claude Design master prompt and an implementation checklist. No redesign has started.
- **Cost added: AED 0.** Only open-source tools (Playwright, axe-core, sharp, Mermaid, expo-notifications). Nothing registered, bought, deployed or launched.
- **Biggest remaining gap:** card entry with Stripe on checkout and booking is not built (only the local mock payment step exists). It needs your Stripe **test** keys.

## 2. Completed work

| Area                             | What was done                                                                                                                                                                                                                       | How it was tested                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Screen audit                     | 95 screens opened with the fictional demo data in both languages; 248 portal page views audited automatically (axe-core WCAG 2.1 AA, every internal link, sideways overflow at 390 px, right to left, English left on Arabic pages) | Automated audit locally: **0 accessibility violations, 0 broken links, 0 overflow** (overflow was 137 before the fixes) |
| Business mode switch             | Manage Products / Manage Services switch; tabs per mode; last mode remembered; gateway "Open workspace" works                                                                                                                       | Unit tests; screenshots in both languages                                                                               |
| Phone layouts                    | Portal CSS fixes (tab rows, tables, forms, admin menu, hidden table labels)                                                                                                                                                         | Audit at 390 px                                                                                                         |
| Arabic                           | Untranslated payment status, admin status and audit actor codes fixed; customer singular forms; order list shows store progress instead of "Paid"                                                                                   | Integration test (order list); audit; screenshots                                                                       |
| Push on phones                   | Permission button, device registration, token refresh, unregister on sign-out, tapped notification opens its item (ADR-0039)                                                                                                        | 5 unit tests (mock), web build. **Not tested on a device or with Firebase** (no Firebase project yet)                   |
| Account deletion and offboarding | Customer deletion flow checked end to end; business staff can leave a business (needed before deleting their account); admins can be suspended (signed out everywhere) and reactivated                                              | 2 integration tests; existing deletion tests                                                                            |
| Signed URLs in logs              | Storage tokens and secret query values replaced with `[redacted]` in request logs                                                                                                                                                   | 3 unit tests with the real logger                                                                                       |
| Dependency advisories            | `minimatch` override (GHSA-g3hv-75wg-m249)                                                                                                                                                                                          | `pnpm audit`: no known vulnerabilities                                                                                  |
| Webhook security                 | Future timestamps, malformed signature headers, signed non-JSON bodies, unsigned deliveries, 2 MB bodies refused before verification                                                                                                | Unit and integration tests with Stripe's HTTP faked (**mock**)                                                          |
| Branding configurable            | App name and ID set per build (`APP_DISPLAY_NAME`, `APP_ID`); brand name and tokens already central                                                                                                                                 | Expo config output checked                                                                                              |
| Vercel compatibility             | No change needed this round; the API's Vercel mode is checked in CI (phase 11)                                                                                                                                                      | CI                                                                                                                      |
| Test fix                         | A time-zone-dependent export test that failed between 8 PM and midnight UTC                                                                                                                                                         | Integration suite                                                                                                       |

Test totals on this branch: unit tests in every package pass (API 83, business 25, admin 6, customer 32, domain 144 and others); integration tests 219 of 219 pass on a fresh database; lint, typecheck and formatting pass; OpenAPI regenerated.

## 3. Incomplete work (not done, and why)

| Item                                                    | Why                                                                                                                                                                          | What it needs                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Stripe card entry on checkout (C-08) and booking (C-12) | Not built; needs test keys to build and verify                                                                                                                               | Your Stripe test account (setup guide, section 4)               |
| Push on iOS                                             | Needs the Firebase iOS SDK in the app                                                                                                                                        | Firebase project and APNs key (later)                           |
| Uploads in production                                   | Production refuses to start without a malware scanner; no reliable no-cost host                                                                                              | Your decision on where ClamAV runs (ADR-0036)                   |
| Requirement items with no screen                        | Category and brand pages, venue map, saved venues, promotion codes, business Clients list, seller promotions, business Settings, admin Customers screen, platform promotions | Your confirmation of which to build (design-handoff/13-gaps.md) |
| Backups switched on                                     | Destination not approved                                                                                                                                                     | Your approval of ADR-0037                                       |
| Visual design                                           | Waits for you to choose a direction                                                                                                                                          | Claude Design prompt (design-handoff/14)                        |
| Real-provider QA (section 9 of the brief)               | **Not performed**: no provider credentials exist yet                                                                                                                         | Accounts in the setup guide                                     |

## 4. Documents generated or updated

- `docs/design-handoff/` (README and sections 1 to 15, `screens/`, `screenshots/`, `storyboard/`, `data/`, `screen-inventory.csv`)
- `docs/adr/0039-screen-audit-mode-switch-push-offboarding.md`
- `docs/FOUNDER_SETUP_GUIDE.md`: accounts needed now and after design, with plan, purpose and what happens when a free allowance runs out; push build steps; the staging payment check corrected (it said a test card payment works; it does not yet)
- `docs/IMPLEMENTATION_STATUS.md` (phase 14), `docs/FOUNDER_DECISIONS.md` (Q9), `docs/LAUNCH_CHECKLIST.md`, `docs/adr/README.md`
- Scripts in `scripts/design-handoff/` to regenerate all of it

## 5. Blockers

- **Technical:** malware scanner host (production); Stripe card entry (staging payments); iOS push SDK.
- **Legal:** no lawyer appointed; legal documents are drafts; data stored in Mumbai (no UAE region on Supabase) needs a legal view.
- **Tax:** no tax adviser appointed; VAT rules and tax documents are proposed defaults.
- **Commercial:** Stripe's UAE Connect configuration not yet confirmed by Stripe; live payments, payouts and the fee model need your approval.

## 6. Your actions

**Now (no cost):**

1. Vercel: confirm the plan and set Spend Management with the pause action (setup guide, section 1).
2. Supabase Free: create `jays-staging` (section 2).
3. Stripe: create the account in **test mode**, turn on Connect (section 4). This unblocks the card-entry work.
4. GitHub: create the `staging` environment and its secrets (section 6).
5. Read the design handoff and give the Claude Design prompt to Claude Design, or tell the team to.

**After design:** Resend (needs a domain, which needs your approval), Firebase (for phone test builds), domain, store accounts.

**Decisions:** scanner host; backup destination; which not-built requirements to build; visual direction.

## 7. Credentials needed

Never paste them in chat; they go into Vercel or GitHub as the setup guide explains.

| Credential                                                            | Where it goes                                       | When                                              |
| --------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------- |
| Supabase staging connection strings, URL, service role key            | Vercel (API), GitHub `staging` environment          | Now                                               |
| Stripe test secret and publishable keys, two webhook signing secrets  | Vercel (API)                                        | Now (webhooks after the first staging deployment) |
| Generated secrets (`JWT_KEYS`, `OTP_SECRET`, `MFA_ENCRYPTION_KEY`, …) | Vercel                                              | At staging deployment                             |
| Resend sending key                                                    | Vercel (API)                                        | After a domain exists                             |
| Firebase service account JSON; `google-services.json`                 | Vercel (API); a private shared folder for the build | With phone test builds                            |

## 8. Costs

No new cost this round. Running costs stay as in `docs/INFRASTRUCTURE_COSTS.md`: your existing Vercel plan; Supabase, Resend, Firebase and GitHub on free plans; Stripe free in test mode. Future costs needing approval: a domain (annual), store fees, and paid tiers if the pilot outgrows the free limits.

## 9. Readiness

| Target              | Ready?                       | What is missing                                                                                                                            |
| ------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Private staging** | Code ready; **not deployed** | Your Vercel plan and spending confirmation, Supabase and Stripe test accounts, deployment approval. Test payments need the card-entry work |
| **Production**      | **No**                       | Malware scanner host, legal and tax sign-off, data residency view, Stripe live approval, backups, approved visual design                   |
| **App Store**       | **No**                       | Approved branding (name, icon, splash), Apple Developer account (fee, approval), iOS push SDK, real-device testing, store review           |
| **Google Play**     | **No**                       | Approved branding, Play Console account (fee, approval), Firebase project file, real-device testing, store review                          |

## 10. Update of 29 November 2026

Answers the founder's "Founder Decisions and Final Preparation" message. Full details: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md), phase 15.

- **Stripe card entry is built** (test mode, ADR-0040): the Payment Element on web checkout and booking, and a card payment page that phones open in the browser. Tested only with Stripe faked; it needs your Stripe test keys to be checked for real. The "biggest remaining gap" in section 1 is now this verification.
- **Malware scanner:** Render Free was assessed against local ClamAV measurements and **rejected** (512 MB of memory against about 1 GB needed; sleeps after 15 minutes; no disk). It was not deployed. **Production stays blocked**; nothing bypasses scanning. Remaining options need your decision: your own always-on hardware, or Oracle Always Free with your approval.
- **Backups:** prepared for a separate private GitHub repository (encrypted on the runner before upload, keys kept by you, daily, 30-day retention, download-and-compare check, failure and staleness alerts, monthly offline copy and restore check). **Switched off** until you approve the final configuration. The restore drill passes in CI.
- **Vercel compatibility:** CI now traces the API like Vercel does and runs Sharp and the health route from that bundle (48.7 MB of the 250 MB limit). No Vercel deployment has been made.
- **Audit re-run:** 248 portal page views, 0 failed pages, 0 accessibility violations, 0 RTL or overflow problems.
- **Design handoff updated:** 96 screens with implemented / incomplete / proposed status, the new card payment screen, journeys by role, design system requirements, refreshed storyboard and CSV. New ZIP in the project files.
- **Setup guide:** GitHub (staging and the backup repository) and Render (not needed) added; accounts needed now: Vercel spending controls, Supabase Free staging project, Stripe test mode, GitHub staging environment. Resend, Firebase, domain and stores wait until after design.
- **Cost added: AED 0.** Nothing registered, bought, deployed or launched.
