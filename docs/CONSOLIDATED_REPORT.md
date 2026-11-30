# Consolidated report: brief of 30 November 2026

30 November 2026. This report answers the founder's consolidated brief of 30 November 2026, in the 23 items its section 29 asks for. The brief repeats much earlier work, so each item says what was **already done before this brief** (phases 0 to 16, up to PR #32) and what is **new in this round** (phase 17, PR #34, [ADR-0043](adr/0043-notification-centre-and-curation.md)).

Every "tested" item says how it was tested. Simulated results are kept apart from real ones, and nothing untested is reported as passed. **Nothing was deployed, no account was created and nothing was bought.**

## 1. Completed functionality

**Already done before this brief:**

- Customer shopping and booking: the Shop Products / Book Services gateway, search and filters, stores and venues, basket, multi-seller checkout, service booking with real availability and holds, home visits, orders, appointments, returns, reviews, support, tax documents, privacy, consent and account deletion.
- Business portal for product, service and hybrid businesses: onboarding and verification, catalogue, stock, delivery zones, fulfilment, returns, branches, staff, services, calendar, home services, portfolio, finance, tax documents, team, promotions, clients, alerts and settings.
- Admin console: approvals, catalogue, bookings, orders, finance (payments, refunds, payouts, disputes, reconciliation, earnings, tax), support, moderation, notifications, content, legal versions, operations, pilot, security, customers, campaigns and promotion moderation.
- Platform: ledger with commission and VAT, simulated payments, in-app notifications, assisted sign-up codes, Sharp image privacy, ClamAV integration (fails closed), encrypted backups (off), private staging configuration and fictional demo data.

**New in this round** (the real gaps found when the brief was checked against the code):

- **Notification centre:**
  - Customers and business users can mute four optional notice types. Order, booking, refund, support and security notices cannot be muted.
  - Admins get an alerts centre with an unread count in the menu, read and unread state, history and per-admin preferences. Each admin sees only the alerts their role can act on.
- **New in-app notices** in English and Arabic: business approved, rejected, suspended or reactivated; commission changed; password changed.
- **Account security:** change password, which signs out other devices, and a list of signed-in devices with sign-out per device, in the customer app and the business portal. The business portal also gets a forgot-password page.
- **Business:** waitlist view and promotion code history.
- **Promotion codes:** can be limited to chosen products, services or categories, and to first purchases only. Codes stay business-funded.
- **Featured curation:** operations choose featured products and businesses for the customer homes. This is editorial and never paid placement.
- **Demo data** gains featured items and a first-purchase code.

## 2. Previously incomplete screens resolved

**Already done before this brief:** all 17 screens marked incomplete on 28 November were resolved on 29 November (PR #31). Each now has a stated status.

**This round:**

- Every screen was moved to the brief's seven-way classification, with a production gate column.
- The three redirect screens (B-07, B-32, A-34) were reviewed against the code and kept on purpose. B-07 is an older per-mode address that forwards to onboarding, because verification is per business. B-32 and A-34 are app roots that forward to the gateway and the dashboard.
- **No screen is incomplete.**

## 3. Newly implemented screens

Seven new screens in this round:

- **C-35** Security and notifications (customer)
- **B-38** Forgot password
- **B-39** Promotion code history
- **B-40** Waitlist
- **B-41** My account
- **A-39** Alerts
- **A-40** Featured

Earlier rounds added 13 new screens on 29 November, including category and brand directories, venues near me, saved venues, promotions, clients, campaigns and admin customers.

## 4. Final screen count

**116 screens:** 35 in the customer app, 41 in the business portal and 40 in the admin console.

| Status                                   | Count | Screens                                                     |
| ---------------------------------------- | ----- | ----------------------------------------------------------- |
| Implemented and tested                   | 102   | All others (tested locally, not on hosted staging)          |
| Implemented but awaiting hosted testing  | 2     | B-09 (direct upload to Vercel Blob), C-33 (device location) |
| Simulated                                | 4     | C-08, C-12, B-28, A-18                                      |
| Incomplete                               | 0     | –                                                           |
| Intentionally redirected                 | 3     | B-07, B-32, A-34                                            |
| Blocked by approved platform limitations | 4     | C-22, B-06, B-12, B-25 (no malware scanner host)            |
| Optional future functionality            | 1     | C-30 (card page of the inactive Stripe adapter)             |

Nine "tested" screens still have a production gate:

- lawyer approval: C-27, C-28, B-31;
- tax adviser: B-29, A-22;
- email provider for self-service codes: C-14, C-15, B-03, B-38.

## 5. Remaining incomplete functionality

These are not built and wait for a founder decision. None of them is hidden behind a screen that claims otherwise.

- **Platform-funded discounts, marketplace-wide admin codes and campaign budgets.** They change who pays for the discount, the VAT base and the ledger, so they need a tax adviser and a ledger design.
- **Commission-change notices for platform-wide fee rules.** Business-specific changes do notify the business.
- **Native phone push and email notifications.** No provider is authorized.
- **Self-service account recovery by email.** Codes are handed over by support.
- **A map view of venues.** No maps account is authorized; "near me" is a list sorted by distance.
- **Saved payment methods.** They need a regulated payment provider.
- **A single admin Settings screen.** Its parts exist separately.

## 6. Updated architecture diagram

The diagram is the first page of the storyboard ([storyboard.pdf](design-handoff/storyboard/storyboard.pdf)). It was updated this round for the notification centre, the separate backup repository and Claude Design.

```mermaid
flowchart LR
  CU["Customer"] --> CA["Customer app (Expo; web on Vercel)"] --> API
  BU["Business team"] --> BP["Business portal (Next.js on Vercel)"] --> API
  AD["Admin"] --> AC["Admin console (Next.js on Vercel)"] --> API
  API["API (NestJS on Vercel functions, Vercel Cron)"] --> DB[("PostgreSQL: local Docker; Render Free for staging")]
  API --> BL[("Vercel Blob, private store")]
  API --> IN["Built in: simulated payments, in-app notification centre, assisted codes, distance in SQL"]
  API -.-> SC["ClamAV: no approved host, uploads fail closed in production"]
  GH["GitHub: code, CI, staging workflows"] -.-> DB
  DB -. "daily, encrypted, when approved" .-> BK["Separate private GitHub repository (backups off)"]
  CD["Claude Design"] -.-> BP
```

## 7. Approved platform allocation

| Platform                            | Used for                                                                                    | Plan                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------- | --------------------- |
| Claude (Claude Code, Claude Design) | Development (Claude Code); visual design from the handoff (Claude Design)                   | Existing subscription |
| ChatGPT                             | Available to the founder; nothing in JAYS depends on it                                     | Existing subscription |
| Vercel                              | Hosting of the API, portals and customer web app; Cron; private Blob storage                | Existing Pro          |
| GitHub                              | Code, CI, staging migration and demo-data workflows, the separate private backup repository | Free                  |
| Render                              | Staging PostgreSQL only (fictional data)                                                    | Free                  |

The per-component detail (limits, overage, persistence, expiry, backups, commercial suitability, security, scalability and approvals) is in the new component matrix in [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md#component-matrix-30-november-2026).

## 8. Removed mandatory external dependencies

**Already done before this brief:**

- Supabase, Stripe, Resend, Firebase and Oracle were removed as requirements (ADR-0041).
- Production no longer needs maps or email keys.

**This round:**

- The repository was checked against the widened list: Google Cloud, Azure, AWS, Twilio, Cloudflare, MongoDB Atlas, Neon, Railway, Upstash, Redis cloud hosting, Sentry, and external analytics, authentication, storage, mapping and notification platforms.
- **No code, environment template or CI workflow requires any of them.** Mentions remain only in the decision history and in the inactive adapters.
- Leftover text that described Stripe card entry, Supabase TLS, Supabase Mumbai residency and Oracle as current was corrected in SECURITY_REVIEW, FOUNDER_DECISIONS (D5, D14, H2, R2, R4 marked superseded) and CLAMAV_HOSTING_REVIEW.
- The widened list is now in CLAUDE.md, README, FOUNDER_DECISIONS, INFRASTRUCTURE_COSTS and the setup guide.

## 9. Inactive optional integrations retained

The following code is kept and is inactive. Using any of it needs explicit founder approval and a new ADR. None is configured anywhere.

| Adapter          | Setting                     |
| ---------------- | --------------------------- |
| Stripe Connect   | `PSP_PROVIDER=stripe`       |
| Resend email     | `NOTIFY_PROVIDER=resend`    |
| Firebase push    | `PUSH_PROVIDER=fcm`         |
| Supabase storage | `STORAGE_PROVIDER=supabase` |

## 10. Updated test results

| Check                                         | Result                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Unit tests                                    | 374 passed                                                                                                    |
| Integration tests (PostgreSQL and Redis)      | 248 passed, including 9 new tests for phase 17; schema registry tests passed                                  |
| Format, lint, typecheck, build, OpenAPI drift | Clean                                                                                                         |
| CI on PR #34                                  | Green (format, lint, types, unit, build, OpenAPI drift, integration, container build, secret scan, audit)     |
| Demo data loads through the real flows        | Passed locally (small and full sets), including the new featured items                                        |
| Screenshots and portal audit                  | See item 11                                                                                                   |
| **Not tested**                                | Nothing on Vercel or Render (not deployed); no real payments; no real email, push or SMS; no physical devices |

## 11. Updated design handoff ZIP

`/mnt/project-files/design-handoff/jays-design-handoff-2026-11-30.zip`, built from the code on 30 November 2026. It contains:

- 116 screens, each with its own specification;
- the brief's seven-way classification and a production gate for every screen;
- 15 journeys, including the new hybrid business journey (J14) and account security and notifications (J15);
- the updated storyboard and architecture diagram;
- the CSV inventory;
- English and Arabic screenshots of every screen;
- the portal audit;
- the 20 deliverables listed in its README.

There is no redesign, and branding is still pending.

## 12. Revised founder setup guide

[FOUNDER_SETUP_GUIDE.md](FOUNDER_SETUP_GUIDE.md):

- **Already done:** the guide was rewritten click by click for existing accounts only, in two parts. Part A prepares everything with no deployment. Part B is done only after your staging authorization.
- **This round:** it now opens with a table of **what you can do now** and **what is blocked**. It states that **GitHub does not need to be connected to Render**. It lists every platform that must not be created, even on a free plan.

## 13. Database recommendation

- **Development:** local PostgreSQL in Docker. No change.
- **Staging:** Render Free PostgreSQL, with fictional data only. It is deleted 30 days after creation and has no backups, so it is rebuilt monthly (about five minutes).
- **Production:** none is authorized. The only option inside the five platforms is a **paid Render PostgreSQL plan** with backups. It needs your explicit authorization ("Do not purchase additional Render resources without my authorization"). Production stays blocked until then. Reliability is not reduced to fit a free plan.

## 14. Storage recommendation

- Use a **private Vercel Blob store**, within the existing Pro credit and protected by a Spend Management limit. It is enough for the pilot's size.
- Files are reached only through short-lived signed API links.
- Images are re-encoded with Sharp, which removes location data.
- Merchant documents need the malware scanner before production (item 16).
- No real merchant document is stored in any repository.

## 15. Backup configuration

- **Already done:** backups are built and **switched off** (`BACKUPS_ENABLED=false`):
  - daily encrypted database dumps to a **separate private GitHub repository**;
  - weekly encrypted image and document backups, each with its own key;
  - 30-day retention, checksums, a staleness alert, a restore check and an offline copy procedure.
- **Encryption:** age public-key encryption, so the GitHub job cannot decrypt. Private keys never go to GitHub.
- **This round:** no change was needed. The brief's requirement (prepared in a separate repository, switched off) was already met.
- **To switch them on:** you create the repository and the keys (setup guide, step 6) and approve.

## 16. Malware scanner status

- **Production blocker kept.** ClamAV is integrated and tested locally and in CI only.
- Render Free cannot run it: it needs about 1 GB of memory, Render Free has 512 MB, sleeps and has no disk.
- Oracle and other free cloud tiers are now explicitly not authorized.
- **Options** ([CLAMAV_HOSTING_REVIEW §5](CLAMAV_HOSTING_REVIEW.md)):
  - a **paid Render instance**, with your authorization; or
  - **keep the blocker**, which is the default.
- Uploads fail closed. File-extension checks are not offered as a substitute.

## 17. Private staging readiness

**Ready to deploy, not deployed.** The Vercel projects, environment templates, GitHub workflows (migrate, demo data), demo accounts and checks are prepared and tested locally. Demo accounts cover a customer, a product business, a service business, a hybrid business and every admin role.

It needs four things from you:

- the Spend Management limit;
- the Render Free database;
- the GitHub staging secrets (entered by you, never in chat);
- your final staging authorization.

## 18. Commercial production readiness

**Not ready, and blocked by design.** Production refuses to start without:

- an authorized production database;
- a malware scanner host;
- a regulated payment provider (it refuses simulated payments).

Self-service account recovery also needs an email provider. Legal and tax sign-off are listed below.

## 19. Legal and tax blockers

- All legal documents remain **drafts**. No lawyer is appointed, and the documents must be reviewed for all seven emirates before launch.
- VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed. This includes the VAT base for business-funded discounts.
- Data residency: Vercel and Render have no UAE region, and the production location is undecided. This needs a data protection review.

## 20. Payment processing blockers

- Payments are simulated. No card data is collected and no money moves.
- Live payments and payouts need a regulated payment provider. Every such provider is outside the five platforms, so each needs your explicit approval, a funds-flow and legal review, and real integration tests.
- No live payments, payouts or tax rules were activated.

## 21. Notification delivery blockers

- All notifications are in the app. That covers the customer inbox, business alerts and the new admin alerts centre, each with preferences.
- No email, SMS or phone push is sent, because no provider is authorized.
- Sign-up and password codes are handed over by support (assisted delivery). That is acceptable for private staging, and a production blocker for self-service recovery.

## 22. Additional costs incurred

**AED 0.** No account was created, nothing was bought, no trial was started and nothing was deployed.

## 23. Remaining founder decisions

1. Final staging authorization, after Spend Management, the Render Free database and the GitHub staging secrets (setup guide, Part A).
2. Production database: authorize a paid Render PostgreSQL plan, or keep production blocked.
3. Malware scanner: authorize a paid Render instance, or keep the blocker.
4. Payment provider: which regulated provider, if any, to approve for later (needs a new ADR).
5. Email or push provider for self-service recovery and notices (needs a new ADR).
6. Backups: create the repository and keys, and approve switching them on.
7. Confirm the proposed commercial defaults ([FOUNDER_DECISIONS.md](FOUNDER_DECISIONS.md)):
   - business-funded codes;
   - commission on the price after the discount;
   - a 90% cap;
   - one use per customer;
   - 200 saved venues;
   - featuring is editorial and unpaid.
8. Platform-funded discounts and marketplace-wide codes: only after a tax adviser's review.
9. Appoint a lawyer and a tax adviser. Decide on data residency.
10. Approve the visual design (from the handoff, with Claude Design) and the final branding. Then approve the pilot business list and launch.
