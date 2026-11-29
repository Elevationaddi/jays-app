# 13. Screen status, limitations and production blockers

How this was checked: every screen was opened with the fictional demo data in English and Arabic; portal screens were also audited automatically at 1440 px and 390 px (axe-core WCAG 2.1 AA, every internal link, sideways overflow, right-to-left and English text left on Arabic pages). A feature was not counted as complete because an endpoint or a screen file exists: each workflow was followed to its end.

Platforms: only Claude, ChatGPT, Vercel, GitHub and Render (ADR-0041). Files are in a private Vercel Blob store, notifications are in-app only, and payments are simulated.

## Resolved in this round (29 November 2026)

The 17 screens previously marked incomplete were reviewed one by one. Each is now implemented (with any limitation stated), simulated, or a named production blocker. Nothing is described as complete when it is not.

- **C-13 Sign in and register:** Resolved: the web build now keeps the sign-in across a page reload (refresh token in sessionStorage for that tab). Limitation: email and password only. Sign-up and password codes are issued by support because no email provider is authorized; Apple, Google and phone sign-in are not offered (no SMS; those accounts are outside the five platforms).
- **C-25 Notifications:** Resolved: notifications are in-app only under the five-platform rule, and the inbox works everywhere. Phone push is an inactive optional adapter (no push provider is authorized).
- **B-16 Order detail and fulfilment:** Resolved: the business enters the courier and tracking number and moves the order through its statuses, which is the approved fulfilment flow. An automatic courier feed is an optional adapter for later.
- **A-03 Set up authenticator:** Reviewed: a real page (scan the authenticator QR code and confirm), reached only from a valid invitation link, so it redirects without one and has no screenshot.

New screens built in this round: category and brand directories, venues near me, saved venues (customer); promotions, clients, client detail, alerts and settings (business); customers, customer detail, campaigns and promotion moderation (admin).

## Simulated (4)

| Screen              | Why                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-08 Checkout       | Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). Promotion codes apply to each business's part of the basket (ADR-0042). |
| C-12 Book a service | Payments use the simulated payment system: no card details are collected and no money moves. Success, decline, timeout and duplicate webhooks, refunds and commission can be tested. Production refuses it until a regulated payment provider is explicitly authorized (ADR-0041). A promotion code takes the discount off the service price only.         |
| B-28 Finance        | Payout accounts and weekly payouts are simulated records, not bank transfers. VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                                                                                                                                                                        |
| A-18 Payouts        | Payout runs, holds, disputes and reconciliation work on simulated payments only. Releasing real payouts needs a regulated provider and founder approval.                                                                                                                                                                                                   |

## Production blockers (10)

| Screen                           | Why                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-22 New support ticket          | Ticket attachments: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                           |
| C-27 Legal documents             | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                                                                                                                                                                                                                                                                                      |
| C-28 Legal document              | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                                                                                                                                                                                                                                                                                      |
| C-30 Card payment page           | Card page of the inactive optional Stripe adapter. It is not used with simulated payments; it matters only once a regulated payment provider is authorized.                                                                                                                                                                                                                                    |
| B-06 Onboarding and verification | Business documents: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                           |
| B-12 Product editor              | Product images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041). Images are re-encoded with Sharp and stored in the private Vercel Blob store. |
| B-25 Portfolio                   | Portfolio images: Uploads in production need a malware scanner host. No approved platform can run ClamAV for free (Render Free sleeps and has no disk; Vercel functions are too small), so production keeps uploads blocked (fails closed). Staging works with document uploads switched off (ADR-0036, ADR-0041).                                                                             |
| B-29 Tax document                | VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                                                                                                                                                                                                                                                                                          |
| B-31 Legal document              | Legal texts are drafts for private testing; a UAE lawyer must approve them before launch.                                                                                                                                                                                                                                                                                                      |
| A-22 Tax                         | VAT rules and tax document wording follow proposed defaults that a UAE tax adviser has not confirmed.                                                                                                                                                                                                                                                                                          |

## Incomplete (0)

None.

## Redirect-only screens (3)

Reviewed: each has no interface of its own on purpose.

- **B-07 Onboarding for one mode (redirect):** Forwards to the onboarding page; verification is per business.
- **B-32 Root (redirect):** Sends to the gateway or sign-in.
- **A-34 Root (redirect):** Sends to the dashboard or sign-in.

## Across the product

- Customer app web preview has addresses only for links opened from outside (orders, appointments, payment, unsubscribe); the browser back button does not move between screens.
- Customer app has no tablet or desktop layout; on wide screens it shows the phone column centred.
- Business workspace in Manage Products mode shows many tabs in two rows on a laptop (now including Promotions, Clients, Alerts and Settings). The information architecture is ready for a designed navigation.
- Branding is a working name ("JAYS") with proposed colours; nothing is final or registered (founder decision D1).
- No email, SMS or phone push: every notification is in the app and the business portal Alerts. Sign-up and password codes are issued by support (production blocker for self-service recovery).
- Production blockers across the product: no production database (Render Free is for staging only), no malware scanner host, no regulated payment provider, no email provider (LAUNCH_CHECKLIST.md).

## Not built (needs a founder decision)

- Platform-funded discounts (the platform paying for a discount): they change who bears the discount, the VAT base and the ledger, so they wait for a tax adviser and a ledger design (ADR-0042). Campaigns are built with business-funded codes.
- A map view of venues: no maps account is authorized. "Near me" is a list sorted by distance (ADR-0041).
- Saved payment methods: they need a regulated payment provider.
- Admin: one Settings screen. Its parts exist separately: emirates in Operations (A-31), notification templates (A-27), legal versions (A-29).
- Customer tab bars differ from the requirement (Shop: Home, Categories/Search, Saved, Cart, Account; Services: Explore, Search, Saved, Appointments, Account). Categories, brands, venues near me and saved venues now exist as screens reached from the homes and Account; the tab bars themselves are part of the navigation design.
