# Final report: five approved platforms and marketplace completion

29 November 2026. This report answers the founder's brief "Mandatory Architecture Correction and Final Development". Every "tested" item says how it was tested. Simulated results are kept separate from real ones, and nothing untested is reported as passed. **Nothing was deployed, no account was created and nothing was bought.**

## 1. Architecture

Only Claude, ChatGPT, Vercel, GitHub and Render are used ([ADR-0041](adr/0041-five-approved-platforms.md), recorded as mandatory in CLAUDE.md).

| Need             | Where it runs                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosting and cron | Vercel (existing Pro plan): the API function, business portal, admin console and customer web app                                            |
| Files            | A private Vercel Blob store. Uploads and downloads go through signed API links (4 MB files)                                                  |
| Database         | Local PostgreSQL (Docker) for development; Render Free PostgreSQL for private staging only                                                   |
| Notifications    | In-app only: the customer inbox and the business portal Alerts. No email, SMS or push                                                        |
| Sign-up codes    | Issued by support in the admin console. Only a hash is stored, the code is shown once, and the audit records the action without the code     |
| Payments         | Simulated payment system stored in PostgreSQL, with signed webhooks retried by the cron. No card data, no money moved. Production refuses it |
| Malware scanning | ClamAV locally and in CI. Production uploads stay blocked (fail closed)                                                                      |
| Images           | Sharp re-encoding (strips EXIF and GPS)                                                                                                      |
| Near me          | A list sorted by distance from branch coordinates, calculated in SQL. No maps account                                                        |
| CI and backups   | GitHub Actions; encrypted backups to a separate private GitHub repository (switched off)                                                     |

Supabase, Stripe, Resend and Firebase remain in the code only as inactive optional adapters. Production no longer requires maps or email keys.

## 2. Functionality built

All of this is backend logic with screens, built on the existing shopping and booking architecture ([ADR-0042](adr/0042-marketplace-completion.md)).

- **Promotion codes**, funded by the business, for both products and services.
  - Discount types: a percentage (up to 90%, with an optional cap) or a fixed amount.
  - Rules: minimum spend, dates, a total limit and a per-customer limit.
  - VAT is calculated on the discounted price, and commission on the price after the discount.
  - Limits are enforced under concurrency with a row lock. A failed or expired payment frees its use.
  - Refusal reasons are shown in English and Arabic.
- **Campaigns:** themed periods run by the platform, which businesses join with codes they fund. They are shown on the customer homes.
- **Saved venues:** up to 200 per customer.
- **Location discovery:** distance sorting and a radius for venues and services, as a list.
- **Category, subcategory and brand pages:** an all-categories directory for both modes and a brands A to Z list. Service search now includes subcategories.
- **Business clients:** only customers who paid an order or had a confirmed booking with that business. Contacts are masked, with private notes, up to 10 tags and consent shown as yes or no.
- **Business promotions:** create, pause and end codes, and join campaigns.
- **Business settings:** switches for team alerts, a default low-stock level, and a support email and phone.
- **Admin customers:** search, restrict (ends every session and blocks sign-in) and reinstate with a reason, and issue one-time codes.
- **Admin campaign management** and **promotion moderation**: operations can pause any code, with a reason the business sees.
- **Web sign-in now survives a page reload.**
- **Staging and demo data:**
  - Demo data covers promotions, the campaign, branch coordinates, saved venues and client notes.
  - Staging workflows target Render and Vercel Blob.
  - Weekly encrypted backups of images and documents, with separate keys (switched off).
- The dependency audit is fixed (a vulnerable zod pulled in by the Vercel Blob client).

## 3. Screens resolved

All 17 screens previously marked incomplete were reviewed, and each now has a stated status.

| Screen                                                                       | Now                | Why                                                                                                 |
| ---------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------- |
| C-13 Sign in                                                                 | Implemented        | Web sign-in now survives a reload. Limitation: email and password only, and codes come from support |
| C-25 Notifications                                                           | Implemented        | In-app only under the five-platform rule                                                            |
| B-16 Order fulfilment                                                        | Implemented        | The business enters the courier and tracking number, which is the approved flow                     |
| C-08 Checkout, C-12 Booking, B-28 Finance, A-18 Payouts                      | Simulated          | Simulated payments and payouts                                                                      |
| C-22 Ticket attachments, B-06 Documents, B-12 Product images, B-25 Portfolio | Production blocker | No approved host for the malware scanner                                                            |
| C-27, C-28, B-31 Legal                                                       | Production blocker | Lawyer's review                                                                                     |
| B-29 Tax documents, A-22 Tax settings                                        | Production blocker | Tax adviser's review                                                                                |
| C-30 Card page                                                               | Production blocker | Belongs to the inactive Stripe adapter; relevant only once a payment provider is authorized         |

**Redirect review:** B-07, B-32 and A-34 are redirects on purpose. A-03 is a real page (authenticator setup) that can only be reached from a valid invitation link.

## 4. Screen count

**109 screens:** 34 in the customer app, 37 in the business portal and 38 in the admin console. 13 of them are new.

| Status             | Count |
| ------------------ | ----- |
| Implemented        | 92    |
| Simulated          | 4     |
| Incomplete         | 0     |
| Production blocker | 10    |
| Redirect only      | 3     |

## 5. Tests

- **Unit tests:** 370 passed.
- **Integration tests against PostgreSQL:** 239 passed, including 17 marketplace tests. They cover commission on the net price, two concurrent orders competing for the last use of a code, a use freed by an expired order, tenant isolation, restrict and reinstate, and assisted codes.
- **CI:** green on PR #31 (format, lint, types, unit, build, OpenAPI drift, integration, container build, secret scan and dependency audit). PR #31 is merged.
- **Portal audit:** 284 page views in English and Arabic at 1440 px and 390 px. Results: 0 accessibility violations, 0 broken links and 0 sideways overflow. The only flags are Latin demo names on Arabic pages, which are fictional user data.
- **Not tested:** nothing has run on Vercel or Render yet (not deployed). No real payment provider was used. No real devices were tested.

## 6. Design handoff ZIP

`/mnt/project-files/design-handoff/jays-design-handoff-2026-11-29-final.zip`. It contains:

- the specification and per-screen requirements for all 109 screens;
- the storyboard PDF (15 flows and mind maps);
- the CSV inventory;
- 263 English and Arabic screenshots;
- the sitemap, navigation and journeys;
- the components and the screen-to-API map;
- responsive, accessibility and design system requirements;
- the Claude Design prompt;
- the implementation checklist and limitations;
- the reports.

Each screen is marked implemented, simulated, incomplete or production blocker. There is no redesign, and branding is pending.

## 7. Setup guide

[FOUNDER_SETUP_GUIDE.md](FOUNDER_SETUP_GUIDE.md) has been rewritten click by click for existing accounts only. It covers:

- **Part A (no deployment):** confirm Vercel Pro, set up Spend Management, create the Render staging database, create the GitHub `staging` environment and its secrets, and prepare the private backup repository.
- **Part B (only after your authorization):** create the four Vercel projects from GitHub, create the private Blob store, migrate the database and load the demo data, then access the demo accounts.
- The monthly rebuild of the Render database.

Render does not need GitHub access, because nothing is deployed on Render.

## 8. Database and storage recommendations

- **Development:** local PostgreSQL. No change.
- **Staging:** Render Free PostgreSQL with fictional data only. It expires 30 days after creation and has no backups, so staging is rebuilt monthly (about five minutes).
- **Production database:** none is authorized. Render Free is "not for production". The option that stays inside the five approved platforms is a **paid Render PostgreSQL plan**, which needs your explicit approval because Render must otherwise stay free. Its price was not checked for this report. Until then, production stays blocked.
- **Storage:** a private Vercel Blob store within the existing Pro credit, protected by Spend Management. No change is needed for the pilot's size.

## 9. Backups

The backups are built and **switched off**:

- daily encrypted database backups to a separate private GitHub repository;
- weekly encrypted images and documents, each with its own key;
- 30-day retention;
- checksums and a staleness alert;
- a restore check;
- an offline copy procedure;
- a separate procedure for restoring files.

The encryption is age public-key encryption, so the GitHub job cannot decrypt. Private keys never go to GitHub. To switch them on, you create the repository and the keys (setup guide, step 6), then set `BACKUPS_ENABLED=true` and later `FILE_BACKUPS_ENABLED=true`.

## 10. Blockers

**Production blockers:**

1. No production database.
2. No malware scanner host.
3. No regulated payment provider (production refuses simulated payments).
4. No email provider, so customers cannot recover an account by themselves.

**Professional sign-offs still needed:**

- legal review of all documents;
- tax review of the VAT rules, including the VAT base for discounts the business funds;
- a data protection review of where production data is stored.

**Other:** App Store and Google Play accounts are outside the five platforms. Real-device testing has not been done.

## 11. Staging readiness

Staging is ready to deploy on Vercel, GitHub and Render Free with fictional data and simulated payments, once you follow the setup guide and give the authorization. The configuration, workflows, environment templates and demo data are prepared and were tested locally. Nothing is deployed.

## 12. Founder actions

1. Set Vercel Spend Management with "pause production deployment" (setup guide, step 2).
2. Create the Render Free database and the GitHub `staging` secrets (steps 3 to 5).
3. Give the final staging authorization, then follow Part B.
4. Confirm the proposed commercial defaults ([FOUNDER_DECISIONS.md](FOUNDER_DECISIONS.md)): codes are funded by the business; commission is charged on the price after the discount; a 90% cap; one use per customer by default; 200 saved venues.
5. Decide on the production database, the scanner host, the payment provider and the email provider. Each is outside today's rule or would be a paid plan.
6. When ready, create the backup repository and keys, and approve switching backups on.
7. Approve the visual design and branding, then the pilot business list (30 product and 20 service businesses in Abu Dhabi). The commercial terms are unchanged: 10% commission, and 0% for each pilot business's first 30 days.

## 13. Expenses

**AED 0** in extra subscriptions. Everything used is open source or an existing account. Vercel Blob and function usage will count against the existing Vercel Pro credit once staging is deployed, and the Spend Management limit pauses the projects instead of charging. Render and GitHub stay on their free plans with no card added.
