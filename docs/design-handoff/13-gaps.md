# 13. Screen status, limitations and production blockers

How this was checked: every screen was opened with the fictional demo data in English and Arabic; portal screens were also audited automatically at 1440 px and 390 px (axe-core WCAG 2.1 AA, every internal link, sideways overflow, right-to-left and English text left on Arabic pages). A feature was not counted as complete because an endpoint or a screen file exists: each workflow was followed to its end.

Platforms: only Claude (including Claude Code and Claude Design), ChatGPT, Vercel, GitHub and Render (ADR-0041, ADR-0043). Files are in a private Vercel Blob store, notifications are in-app only, and payments are simulated.

## This round (30 November 2026)

The brief of 30 November 2026 was checked against the code first. Most of it was already built before the brief; only real gaps were built (ADR-0043). New screens: security and notifications (C-35); forgot password, promotion code history, waitlist and my account (B-38 to B-41); alerts and featured (A-39, A-40). The three redirect screens were reviewed and kept on purpose.

## Notes per screen

- **C-13 Sign in and register:** Resolved: the web build now keeps the sign-in across a page reload (refresh token in sessionStorage for that tab). Limitation: email and password only. Sign-up and password codes are issued by support because no email provider is authorized; Apple, Google and phone sign-in are not offered (no SMS; those accounts are outside the five platforms).
- **C-14 Verify email code:** Codes are handed over by support (assisted delivery) because no email provider is authorized.
- **C-15 Reset password:** Codes are handed over by support (assisted delivery) because no email provider is authorized.
- **C-25 Notifications:** Resolved: notifications are in-app only under the five-platform rule, and the inbox works everywhere. Phone push is an inactive optional adapter (no push provider is authorized).
- **C-33 Venues near me:** Uses the device location. Tested in a desktop browser with a fixed location; location permission on physical phones has not been tested.
- **C-35 Security and notifications:** New on 30 November 2026 (ADR-0043): change password, devices and notice preferences.
- **B-03 Verify email:** Codes are handed over by support (assisted delivery) because no email provider is authorized.
- **B-07 Onboarding for one mode (redirect):** Reviewed 30 November 2026 and kept: an older per-mode address. Verification is per business, not per mode, so it forwards to the onboarding page (B-06); a separate page would only repeat it.
- **B-09 Storefront:** Logo and banner go from the browser straight to the private Vercel Blob store. Locally this runs against the storage adapter used in tests; the real Blob upload can only be confirmed on hosted staging.
- **B-16 Order detail and fulfilment:** Resolved: the business enters the courier and tracking number and moves the order through its statuses, which is the approved fulfilment flow. An automatic courier feed is an optional adapter for later.
- **B-32 Root (redirect):** Reviewed 30 November 2026 and kept: the portal root forwards to the gateway (B-04), which asks a signed-out visitor to sign in (B-01). A page here would add a click and nothing else.
- **B-38 Forgot password:** New on 30 November 2026 (ADR-0043). Codes are handed over by support (assisted delivery) because no email provider is authorized.
- **B-39 Promotion code history:** New on 30 November 2026 (ADR-0043).
- **B-40 Waitlist:** New on 30 November 2026 (ADR-0043).
- **B-41 My account:** New on 30 November 2026 (ADR-0043).
- **A-03 Set up authenticator:** Reviewed: a real page (scan the authenticator QR code and confirm), reached only from a valid invitation link, so it redirects without one and has no screenshot.
- **A-34 Root (redirect):** Reviewed 30 November 2026 and kept: the console root forwards to the dashboard (A-04), which asks anyone not signed in to sign in with the authenticator (A-01).
- **A-39 Alerts:** New on 30 November 2026 (ADR-0043).
- **A-40 Featured:** New on 30 November 2026 (ADR-0043). Featuring is editorial, never paid placement (proposed rule).

## Implemented but awaiting hosted testing (2)

| Screen              | Production gate | Why                                                                                                                                                                                                       |
| ------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-33 Venues near me | –               | Uses the device location. Tested in a desktop browser with a fixed location; location permission on physical phones has not been tested.                                                                  |
| B-09 Storefront     | –               | Logo and banner go from the browser straight to the private Vercel Blob store. Locally this runs against the storage adapter used in tests; the real Blob upload can only be confirmed on hosted staging. |

## Simulated (4)

| Screen              | Production gate                         | Why                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-08 Checkout       | Regulated payment provider              | Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). Promotion codes apply to each business's part of the basket (ADR-0042). |
| C-12 Book a service | Regulated payment provider              | Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). A promotion code takes the discount off the service price only.         |
| B-28 Finance        | Regulated payment provider; tax adviser | Payout accounts and weekly payouts are simulated records, not bank transfers. VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                                                                                                                                                                        |
| A-18 Payouts        | Regulated payment provider              | Payout runs, holds, disputes and reconciliation work on simulated payments only. Releasing real payouts needs a regulated provider and founder approval.                                                                                                                                                                                                   |

## Incomplete (0)

None.

## Intentionally redirected (3)

- **B-07 Onboarding for one mode (redirect):** Forwards to the onboarding page; verification is per business. Reviewed 30 November 2026 and kept: an older per-mode address. Verification is per business, not per mode, so it forwards to the onboarding page (B-06); a separate page would only repeat it.
- **B-32 Root (redirect):** Sends to the gateway or sign-in. Reviewed 30 November 2026 and kept: the portal root forwards to the gateway (B-04), which asks a signed-out visitor to sign in (B-01). A page here would add a click and nothing else.
- **A-34 Root (redirect):** Sends to the dashboard or sign-in. Reviewed 30 November 2026 and kept: the console root forwards to the dashboard (A-04), which asks anyone not signed in to sign in with the authenticator (A-01).

## Blocked by approved platform limitations (4)

| Screen                           | Production gate      | Why                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-22 New support ticket          | Malware scanner host | Ticket attachments: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                           |
| B-06 Onboarding and verification | Malware scanner host | Business documents: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                           |
| B-12 Product editor              | Malware scanner host | Product images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041). Images are re-encoded with Sharp and stored in the private Vercel Blob store. |
| B-25 Portfolio                   | Malware scanner host | Portfolio images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                             |

## Optional future functionality (1)

| Screen                 | Production gate            | Why                                                                                                                                                         |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-30 Card payment page | Regulated payment provider | Card page of the inactive optional Stripe adapter. It is not used with simulated payments; it matters only once a regulated payment provider is authorized. |

## Implemented and tested, with a production gate

| Screen                 | Gate                                | Why                                                                                                                               |
| ---------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| C-14 Verify email code | Email provider (self-service codes) | Codes are handed over by support (assisted delivery) because no email provider is authorized.                                     |
| C-15 Reset password    | Email provider (self-service codes) | Codes are handed over by support (assisted delivery) because no email provider is authorized.                                     |
| C-27 Legal documents   | Lawyer approval                     | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                         |
| C-28 Legal document    | Lawyer approval                     | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                         |
| B-03 Verify email      | Email provider (self-service codes) | Codes are handed over by support (assisted delivery) because no email provider is authorized.                                     |
| B-29 Tax document      | Tax adviser                         | VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                             |
| B-31 Legal document    | Lawyer approval                     | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                         |
| B-38 Forgot password   | Email provider (self-service codes) | New on 30 November 2026 (ADR-0043). Codes are handed over by support (assisted delivery) because no email provider is authorized. |
| A-22 Tax               | Tax adviser                         | VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                             |

## Across the product

- Customer app web preview has addresses only for links opened from outside (orders, appointments, payment, unsubscribe); the browser back button does not move between screens.
- Customer app has no tablet or desktop layout; on wide screens it shows the phone column centred.
- Business workspace in Manage Products mode shows many tabs in two rows on a laptop (now including Promotions, Clients, Alerts and Settings). The information architecture is ready for a designed navigation.
- Branding is a working name ("JAYS") with proposed colours; nothing is final or registered (founder decision D1).
- No email, SMS or phone push: every notification is in the in-app centre (customer inbox, business Alerts, admin Alerts), with unread counts, history and preferences. Sign-up and password codes are issued by support (production blocker for self-service recovery).
- Nothing is deployed, so no screen has been tested on hosted staging, with real payments, real notifications or on physical devices.
- Production blockers across the product: no production database (Render Free is for staging only), no malware scanner host, no regulated payment provider, no email provider (LAUNCH_CHECKLIST.md).

## Not built (needs a founder decision)

- Admin marketplace-wide promotion codes and campaign budgets: they are platform-funded, so they wait for the same tax and ledger review (ADR-0043).
- Commission-change notices for platform-wide fee rules: only business-specific rules notify the business today (ADR-0043).
- Native phone push and email notifications: no push or email provider is authorized (ADR-0041). The adapters stay inactive.
- Platform-funded discounts (the platform paying for a discount): they change who bears the discount, the VAT base and the ledger, so they wait for a tax adviser and a ledger design (ADR-0042). Campaigns are built with business-funded codes.
- A map view of venues: no maps account is authorized. "Near me" is a list sorted by distance (ADR-0041).
- Saved payment methods: they need a regulated payment provider.
- Admin: one Settings screen. Its parts exist separately: emirates in Operations (A-31), notification templates (A-27), legal versions (A-29).
- Customer tab bars differ from the requirement (Shop: Home, Categories/Search, Saved, Cart, Account; Services: Explore, Search, Saved, Appointments, Account). Categories, brands, venues near me and saved venues now exist as screens reached from the homes and Account; the tab bars themselves are part of the navigation design.
