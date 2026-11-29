# ADR-0041: Five approved platforms (Claude, ChatGPT, Vercel, GitHub, Render)

Status: Accepted (mandatory founder constraint). **Supersedes** the provider choices in ADR-0024, ADR-0030 (Stripe as the payment path), ADR-0031 (Resend, Firebase), ADR-0032 (Supabase storage) and ADR-0033 (Supabase database). Their code stays as inactive optional adapters.

Date: 2026-11-29

## Context

The founder's brief of 29 November 2026 ("Mandatory Architecture Correction") allows **only** Claude, ChatGPT, Vercel, GitHub and Render. Claude, ChatGPT and Vercel are the only paid subscriptions. GitHub and Render must stay inside their free allowances. No other account, platform, subscription or paid infrastructure is authorized. Open-source and locally run tools are allowed. Supabase, Stripe, Resend, Firebase and Oracle are no longer required.

We checked the real limits of the allowed platforms (official pages, 29 November 2026):

| Platform                | What the free or existing plan gives                                                                                                                                                                                                                                     | What it means here                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Render Free PostgreSQL  | 1 GB, one free database per workspace, **expires 30 days after creation** (14-day grace, then deleted), **no backups**, no connection pooling, "do not use for production"                                                                                               | Good for **staging with fictional data**, recreated monthly. Not a production database.                |
| Render Free web service | Spins down after 15 minutes idle, about a minute to wake, ephemeral disk, 750 instance hours a month, no free background workers or cron                                                                                                                                 | Unsuitable for an always-on ClamAV scanner (ADR-0036 review stands).                                   |
| Vercel (Pro, existing)  | Functions, cron, and **Vercel Blob** with **private** stores (every read and write needs the store token; files are served through your own authenticated route). Usage counts against the monthly credit, then on-demand. Spend Management can notify or pause projects | API, portals and web app on Vercel. Files in a private Blob store. Spend Management limit is required. |
| GitHub Free             | Actions minutes for private repositories, environments, encrypted secrets, releases                                                                                                                                                                                      | CI, staging workflows, encrypted backup repository.                                                    |

## Decision

1. **Hosting: Vercel** for the API (one function), the business and admin portals and the customer web build. **Database: PostgreSQL** everywhere: local Docker for development, **Render Free PostgreSQL for private staging only**. A production database is an open **blocker**: Render Free is not for production, and no other database provider is authorized.
2. **Files: a private Vercel Blob store** (`STORAGE_PROVIDER=vercel-blob`, `BLOB_READ_WRITE_TOKEN` server side only). Uploads go through the API (`PUT` to an HMAC-signed API URL, so the 4.5 MB function body limit sets a **4 MB** file limit) and downloads through short-lived signed API URLs. Nothing is public. Images are still re-encoded with Sharp and scanned before use.
3. **Notifications: in-app only** (`NOTIFY_PROVIDER=none`, `PUSH_PROVIDER=none`). No email, SMS or push provider is used.
   - Every notification is stored and shown in the app's inbox and the business portal's Alerts.
   - Sign-up and password codes cannot be emailed. The API says `delivery: "assisted"` and the app tells the person to contact support. Support (role `support` or `operations`) checks the caller and issues a one-time code in the admin console: only its hash is stored, it is shown once, and it is audited without the code. The endpoint refuses when an email provider is configured.
   - Admin invitations show a one-time link to the inviting admin instead of emailing it.
   - **Limitation:** self-service email recovery does not exist. Recorded as a production blocker until an email provider is approved.
4. **Payments: the simulated payment system** (`PSP_PROVIDER=mock`). Its state (intents, refunds, payouts, connected accounts) is now kept in PostgreSQL (`simulated_psp_objects`, `simulated_psp_events`), so it works across Vercel function instances. Its webhooks are signed with `PSP_WEBHOOK_SECRET`, queued, delivered by the API to itself, and retried by the minute cron with back-off. Refunds lock the payment row so two refunds can never exceed the captured amount.
   - It tests success, decline, timeout and duplicate webhooks, refunds, commissions, disputes, payouts and reconciliation with fictional data. It collects **no card data** and moves **no money**.
   - **Production refuses it** (`PSP_PROVIDER=mock` is invalid with `APP_ENV=production`), so real payments stay disabled until a regulated provider is explicitly authorized. There is no independent custody or escrow.
5. **Malware scanning:** ClamAV runs locally and in CI (Docker). No approved host can run it for production: Render Free sleeps and has no persistent disk, Oracle is not approved, and no hosting may be bought. **Production uploads stay blocked** (scanner fails closed). This is not bypassed.
6. **Maps:** no maps account. "Near me" is a **list** sorted by distance from branch coordinates (haversine in SQL). Businesses enter their branch coordinates in the portal. The customer's position is asked for only from a button, rounded to about 100 m, sent with that one search and never stored.
7. **Backups:** encrypted to a separate private GitHub repository (ADR-0037), adapted to Render PostgreSQL, plus weekly encrypted exports of images and private documents to **separate keys**. Every schedule stays **disabled** until approved.
8. **Inactive optional adapters** (kept, not used, not required by configuration): Stripe (`PSP_PROVIDER=stripe`), Resend (`NOTIFY_PROVIDER=resend`), Firebase (`PUSH_PROVIDER=fcm`), Supabase storage (`STORAGE_PROVIDER=supabase`). Using any of them needs the founder's explicit approval and a new ADR.
9. **Configuration:** production no longer requires `MAPS_KEY` or `EMAIL_KEY`. `EMAIL_KEY` and `EMAIL_FROM` are required only with the Resend adapter, and `BLOB_READ_WRITE_TOKEN` only with Vercel Blob.

## Consequences

- Extra subscription cost stays **AED 0**. Vercel Blob and function usage count against the existing Vercel Pro credit; the founder must set a Spend Management limit with "pause projects" before staging is deployed, so usage can never become an unapproved charge.
- Staging can run end to end on Vercel, Render and GitHub with fictional data and simulated payments.
- Production is blocked by: no production database, no malware scanner host, no regulated payment provider, no email for account recovery, plus the legal, tax, data protection and security reviews (LAUNCH_CHECKLIST.md).
- Render Free databases expire after 30 days: staging is rebuilt monthly (migrate and load the demo data again; about five minutes).

## Tests

- `packages/config/src/env.test.ts`: production without maps or email keys, `none` providers, Vercel Blob needs its token, simulated payments refused in production.
- `apps/api/src/payments/simulated-store.int.test.ts`: a payment confirmed on one instance and settled with one signed webhook; a decline; racing refunds (only one succeeds) and idempotent keys; webhook retry after a 503; idempotent payouts.
- `apps/api/src/marketplace/marketplace.int.test.ts`: assisted codes only without email, audited without the code; the venue distance sort and radius.
