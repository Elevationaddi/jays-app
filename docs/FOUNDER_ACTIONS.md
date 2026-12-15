# Founder actions

Market readiness audit, 30 November 2026. Only the things that genuinely need you. Everything else is in [REMAINING_DEVELOPMENT_ROADMAP.md](REMAINING_DEVELOPMENT_ROADMAP.md) under "can be completed independently". Never paste keys or passwords into chat: credentials go into Vercel, Render or GitHub settings as [FOUNDER_SETUP_GUIDE.md](FOUNDER_SETUP_GUIDE.md) explains.

## A. Decisions (no cost unless stated)

| #   | Decision                                                                                                                                     | Why it matters                                             | Recommendation                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Authorize **private staging** (fictional data, simulated payments) on Vercel + Render Free                                                   | Nothing has ever run on the real platforms (PB-11)         | Authorize now; it costs nothing beyond the Vercel credit with Spend Management                                                     |
| A2  | Approve a **Vercel Sandbox spike** for the malware scanner (development only, a few dollars of usage at most)                                | Could remove the scanner blocker without a new platform    | Approve the spike; decide on production use after seeing the measured cost                                                         |
| A3  | Choose the **production database**: a paid Render PostgreSQL plan                                                                            | Render Free expires and has no backups                     | Approve a paid Render plan with backups when you are ready for the pilot (exception: Render paid)                                  |
| A4  | Choose **one regulated payment provider** (exception)                                                                                        | No real payments or payouts are possible otherwise         | Compare Stripe (adapter exists), Checkout.com, Network International, Tap, Telr; pick one with split settlement and no monthly fee |
| A5  | Choose **one transactional email sender** (exception), or accept support-issued codes for an invited pilot only                              | Self-service sign-up and recovery are impossible otherwise | Approve an email sender before any public launch                                                                                   |
| A6  | Decide whether **push notifications** are needed at launch (Firebase is not authorized)                                                      | Appointment reminders only appear when the app is opened   | Optional for the pilot; recommended for public launch                                                                              |
| A7  | Decide who bears **payment processing fees** (JAYS or merchants)                                                                             | Needed for the ledger and merchant agreement               | Decide with the lawyer and accountant                                                                                              |
| A8  | Confirm the proposed **commercial defaults** (business-funded codes, commission on net price, 90% cap, 1 use per customer, 200 saved venues) | Built as proposed defaults                                 | Confirm or change                                                                                                                  |
| A9  | Decide **repository visibility** (it is public today)                                                                                        | All code and commercial documents are visible to anyone    | Consider making it private before launch; check GitHub Free limits for private repositories (environments) first                   |
| A10 | Approve the **pilot business list** (30 product, 20 service, Abu Dhabi)                                                                      | Pilot promotion is recorded per approved business          | After blockers PB-01 to PB-07 are resolved                                                                                         |
| A11 | Agree **RTO and RPO** for recovery                                                                                                           | None is set                                                | RPO 24 h, RTO 4 h for the pilot (proposed)                                                                                         |
| A12 | Decide on **App Store and Google Play** accounts (outside the five platforms)                                                                | Needed to publish the mobile app                           | Apple Developer Program (US$99 a year) and Google Play Console (US$25 once) when ready                                             |

## B. Credentials and setup (in the platform settings, never in chat)

| #   | Action                                                                                      | When                    |
| --- | ------------------------------------------------------------------------------------------- | ----------------------- |
| B1  | Set Vercel Spend Management with "pause projects"                                           | Before staging          |
| B2  | Create the Render Free staging database and the GitHub `staging` environment secrets        | Staging                 |
| B3  | Create the four Vercel staging projects and the private Blob store                          | Staging                 |
| B4  | Create the private backup repository and the three age key pairs; keep private keys offline | Before pilot            |
| B5  | Payment provider account and test keys (after A4)                                           | After approval          |
| B6  | Email sender account and domain records (after A5)                                          | After approval          |
| B7  | A domain name for the apps, email and deep links                                            | Before pilot            |
| B8  | Apple and Google developer accounts (after A12)                                             | Before store submission |
| B9  | Physical iOS and Android test devices                                                       | Before pilot            |

## C. Professional appointments

| #   | Who                        | For                                                                                          |
| --- | -------------------------- | -------------------------------------------------------------------------------------------- |
| C1  | UAE lawyer                 | Terms, privacy, merchant agreement, policies, licensing, home services, data residency, PDPL |
| C2  | UAE tax adviser            | VAT registration and TRN, VAT rules, invoices, credit notes, corporate tax                   |
| C3  | Accountant                 | Reconciliation and month-end close procedure with real settlement data                       |
| C4  | (Optional) security tester | External penetration test before the public launch                                           |

## D. Operations

Staff the 9 AM to 9 PM support rota; write the merchant training guide (development can draft it); name an incident owner.
