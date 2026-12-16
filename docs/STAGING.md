# Private staging runbook

Design: [ADR-0035](adr/0035-private-staging.md) (private staging) and [ADR-0041](adr/0041-five-approved-platforms.md) (five approved platforms). Click-by-click steps for the founder: [FOUNDER_SETUP_GUIDE.md](FOUNDER_SETUP_GUIDE.md). Costs: [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).

> **Status: prepared, not deployed.** Staging may be deployed only after the founder confirms the configuration, sets the Vercel spending limit and gives the final staging authorization. Keys never go through chat.

## What staging is

Staging is a private copy of the whole application, filled with fictional demonstration data, running **only on Vercel, GitHub and Render Free**:

- customer web app, business portal and admin console (Vercel);
- API with its cron jobs (Vercel);
- private file storage (a private Vercel Blob store);
- PostgreSQL (Render Free, rebuilt every month because free databases expire after 30 days);
- migrations and demo data (GitHub Actions, manual).

Rules:

- **Who can get in:** only invited people (Vercel sign-in on the web apps, an access header on the API, invite-only sign-up).
- **Payments:** simulated. No card details are collected and no money moves. Declines, timeouts and refunds can be tested ([SIMULATED_PAYMENTS.md](SIMULATED_PAYMENTS.md)).
- **Notifications:** in-app only. No email, SMS or push.
- **Documents:** real documents cannot be uploaded.
- **Search engines:** nothing is indexed.
- **Data:** no real personal information.

| Piece              | Service                                 | Plan                         |
| ------------------ | --------------------------------------- | ---------------------------- |
| 4 staging projects | Vercel (existing account)               | Existing Hobby (ADR-0044)    |
| Files              | Vercel Blob, **private** store, Dubai   | Hobby allowance              |
| Database           | Render Free PostgreSQL `jays-staging`   | Free (expires after 30 days) |
| Notifications      | In-app inbox and business Alerts        | Built in                     |
| Payments           | Simulated payment system                | Built in                     |
| Migrations, demo   | Vercel Sandbox, or GitHub Actions       | Hobby allowance / free       |
| Malware scanning   | Mock scanner (document uploads are off) | –                            |

> **As deployed on 30 November 2026 (ADR-0044):** the Vercel account is on the Hobby plan, which
> has no paid overages and allows one cron run a day. The API therefore sets `REQUEST_TICKS=on`
> (schedules run after ordinary requests) and `vercel.json` keeps one daily cron. Functions run in
> Singapore (`sin1`) next to the Render database. The three apps require Vercel Authentication on
> every deployment. Migrations and demo data were run from a Vercel Sandbox because GitHub
> environments could not be configured with the connected access.

> **Demo portal (5 December 2026, ADR-0050):** one protected entry to every demo account at
> https://jays-demo-portal.vercel.app, with a switcher in each app and a protected demo-data reset
> that loads the database from inside the API. Guide and checklists: [DEMO_PORTAL.md](DEMO_PORTAL.md).
> Extra variables: `DEMO_PORTAL=on` and `DEMO_PORTAL_SECRET` (Sensitive) in the API and admin
> projects; `DEMO_PORTAL_URL`, `DEMO_CUSTOMER_URL`, `DEMO_BUSINESS_URL`, `DEMO_ADMIN_URL` in the
> admin project; `DEMO_PORTAL` and `DEMO_PORTAL_URL` in the business project;
> `EXPO_PUBLIC_DEMO_PORTAL` and `EXPO_PUBLIC_DEMO_PORTAL_URL` in the web project.

## 0. Before the first deployment (founder)

Each step is described click by click in the setup guide.

- [ ] Confirm the Vercel plan is **Pro** (setup guide, step 1).
- [ ] Set **Spend Management** with a low amount and **pause projects** (setup guide, step 2).
- [ ] Create the four projects from GitHub, Render database and private Blob store (steps 3 to 5).
- [ ] Add the environment variables and GitHub staging secrets (steps 6 and 7).
- [ ] Give the final staging authorization.

## 1. The four staging projects

| Project                 | Root directory  | Framework preset      | Deployment Protection                             |
| ----------------------- | --------------- | --------------------- | ------------------------------------------------- |
| `jays-staging-api`      | `apps/api`      | Other (`vercel.json`) | **Vercel Authentication: off** (API gates itself) |
| `jays-staging-business` | `apps/business` | Next.js               | Vercel Authentication: **Standard Protection**    |
| `jays-staging-admin`    | `apps/admin`    | Next.js               | Vercel Authentication: **Standard Protection**    |
| `jays-staging-web`      | `apps/customer` | Other (`vercel.json`) | Vercel Authentication: **Standard Protection**    |

- **Production branch:** `main`. In these projects "Production" means staging; cron jobs run only on Production deployments.
- **Function region:** in `jays-staging-api`, **Settings → Functions → Function Region**, choose the region closest to the Render database (Frankfurt `fra1` for a Frankfurt database, Singapore `sin1` for Singapore).
- **Domains:** no custom domain. **Do not turn on Password Protection**: it is a paid add-on.

## 2. Environment variables

Add every value under **Settings → Environment Variables**, environment **Production**, and mark secrets **Sensitive**. Generate random values with `node scripts/staging/generate-secrets.mjs` on your own computer; it prints to your terminal only.

### `jays-staging-api`

| Variable                                                                      | Value                                                                                              |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `APP_ENV`                                                                     | `staging`                                                                                          |
| `DATABASE_URL`                                                                | Render **External Database URL** with `?sslmode=require` added at the end                          |
| `RATE_LIMIT_STORE` / `SCHEDULERS` / `DB_POOL_MAX` / `TRUST_PROXY_HOPS`        | `postgres` / `off` / `3` / `1`                                                                     |
| `REQUEST_TICKS`                                                               | `on` on the Hobby plan (ADR-0044); `off` on Pro with the three frequent crons in `vercel.json`     |
| `CRON_SECRET`                                                                 | generated                                                                                          |
| `STAGING_ACCESS_TOKEN`                                                        | generated (also given to the three other projects)                                                 |
| `SIGNUP_MODE` / `SIGNUP_ALLOWLIST`                                            | `allowlist` / the testers' emails, comma separated, plus `@demo.jays.example`                      |
| `DOCUMENT_UPLOADS`                                                            | `disabled`                                                                                         |
| `API_PUBLIC_URL`                                                              | `https://jays-staging-api.vercel.app/v1` (the project's address)                                   |
| `CORS_ORIGINS`                                                                | the business, admin and web `https://…vercel.app` addresses                                        |
| `ADMIN_WEB_URL`, `BUSINESS_WEB_URL`                                           | the admin and business addresses                                                                   |
| `JWT_KEYS`                                                                    | `stg1:` + generated                                                                                |
| `OTP_SECRET`, `MFA_ENCRYPTION_KEY`, `STORAGE_SIGNING_SECRET`, `METRICS_TOKEN` | generated, each different                                                                          |
| `STORAGE_PROVIDER` / `STORAGE_BUCKET`                                         | `vercel-blob` / `jays-files` (must match the demo-data workflow)                                   |
| `BLOB_READ_WRITE_TOKEN`                                                       | added automatically when the private Blob store is connected to this project (setup guide, step 5) |
| `MALWARE_SCANNER`                                                             | `mock` (document uploads are off)                                                                  |
| `NOTIFY_PROVIDER` / `PUSH_PROVIDER`                                           | `none` / `none`                                                                                    |
| `PSP_PROVIDER` / `PSP_WEBHOOK_SECRET`                                         | `mock` / generated                                                                                 |
| `MOCK_PAYMENT_OUTCOMES`                                                       | `true` (lets testers choose a decline or a timeout; production refuses it)                         |
| `DELIVERY_PARTNER`                                                            | `none`                                                                                             |
| `ADMIN_SETUP_SECRET`                                                          | leave unset; set (generated, 32+ characters) only while creating a first superadmin from `/setup`  |

Do **not** add `EMAIL_KEY`, `MAPS_KEY`, Supabase, Stripe or Firebase values: those adapters are inactive.

### `jays-staging-business` and `jays-staging-admin`

| Variable               | Value                                                                       |
| ---------------------- | --------------------------------------------------------------------------- |
| `APP_ENV`              | `staging` (shows the demonstration-data notice)                             |
| `API_URL`              | `https://jays-staging-api.vercel.app/v1`                                    |
| `STAGING_ACCESS_TOKEN` | the same value as the API's. Server-side only: it never reaches the browser |
| `ADMIN_SETUP_SECRET`   | admin project only, and only with the API's value (see above)               |

### `jays-staging-web`

| Variable                           | Value                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_APP_ENV`              | `staging` (notice, noindex)                                                                             |
| `EXPO_PUBLIC_API_URL`              | `https://jays-staging-api.vercel.app/v1`                                                                |
| `EXPO_PUBLIC_WEB_URL`              | the customer web build's own address                                                                    |
| `EXPO_PUBLIC_STAGING_ACCESS_TOKEN` | the same token. It is visible inside the web app, which only Vercel team members can open (ADR-0035 §2) |

### Sign-up and password codes without email

With `NOTIFY_PROVIDER=none` the app says the code must come from support. A support or operations admin opens **Admin → Customers**, finds the person, checks who they are, and presses **Issue a one-time code**. The code is shown once, only its hash is stored, and the audit log records the action without the code (ADR-0041). Admin invitations likewise show a one-time link to the inviting admin.

## 3. Database: migrations and demonstration data

Migrations never run inside Vercel. Two manual GitHub Actions workflows do it, from the **Actions** tab.

1. **Environment secrets** in **Settings → Environments → `staging`** (create it with **New environment**). Add yourself under **Required reviewers**, so every staging run waits for your approval. GitHub Free offers environments only for **public** repositories, which `jays-app` is today; if it is ever made private, move these to repository secrets.
   - `STAGING_DATABASE_URL`: the Render External Database URL with `?sslmode=require`;
   - `STAGING_MFA_ENCRYPTION_KEY`: the same value as the API's `MFA_ENCRYPTION_KEY`;
   - `STAGING_BLOB_READ_WRITE_TOKEN`: the same value as the API's `BLOB_READ_WRITE_TOKEN`, so demo images land in the staging store;
   - `STAGING_STORAGE_SIGNING_SECRET`: the same value as the API's `STORAGE_SIGNING_SECRET`;
   - `DEMO_CREDENTIALS_PASSPHRASE`: a long passphrase from your password manager.
   - Environment **variable** `STAGING_API_PUBLIC_URL`: the API address ending in `/v1`.
2. **Run "Staging: migrate database"** (type `staging` to confirm). It refuses any database that is not marked as staging.
3. **Run "Staging: load demonstration data"** (type `fictional-demo-data`). It loads the fictional dataset ([DEMO_DATA.md](DEMO_DATA.md)) with newly generated passwords. The credentials file is encrypted with your passphrase and kept as a workflow artifact for one day.

**Monthly rebuild.** Render deletes a free database 30 days after creation (plus 14 days of grace). Before that, create a new free database, update `DATABASE_URL` in `jays-staging-api` and `STAGING_DATABASE_URL` in GitHub, redeploy the API, and run both workflows again (about five minutes). Demo data is fictional, so nothing real is lost.

## 4. First deployment checks

Record results in `IMPLEMENTATION_STATUS.md` under "Staging-tested". Nothing is marked tested until it has actually run.

- [ ] `GET /v1/health` answers 200 without the header. `GET /v1/health/ready` shows `database: up`.
- [ ] `GET /v1/categories` without `x-staging-access` answers **401** `STAGING_ACCESS_REQUIRED`; with it, 200.
- [ ] `robots.txt` disallows everything and every response has `X-Robots-Tag: noindex`.
- [ ] The business, admin and web addresses ask for a Vercel sign-in in a private window.
- [ ] Each page shows the demonstration-data notice, in English and Arabic, and says payments are simulated.
- [ ] Registering with an email that is not on the list answers "invitation only". An allowed sign-up says to contact support for the code, and support can issue one.
- [ ] The **Cron Jobs** tab of `jays-staging-api` lists the jobs, and their runs answer 200.
- [ ] A product image uploads, is re-encoded, and displays through a signed API link (the Blob store is private).
- [ ] A simulated card payment marks an order paid; choosing "decline" leaves it unpaid; a refund from the business portal appears in the admin ledger.
- [ ] A booking with the demo promotion code shows the discount and the commission on the price after the discount.
- [ ] "Use my location" in Book Services lists venues by distance.
- [ ] Sign-in rate limiting answers 429 after repeated wrong passwords.
- [ ] After a few days, compare Vercel's usage page (functions, Blob) with INFRASTRUCTURE_COSTS.md.

## 5. Health and monitoring

- **Liveness:** `/v1/health`. **Readiness:** `/v1/health/ready`. **Metrics:** `/v1/metrics`, with `METRICS_TOKEN`.
- Vercel's logs and the admin operations page (outbox, failed notifications, simulated webhooks) are the monitoring. No paid monitoring service is used.

## 6. Rollback

- **Application:** **Deployments**, choose the last good deployment, **⋯ → Promote**. If the API changed a contract, roll the portals back at the same time.
- **Database:** migrations only move forward. Staging resets by creating a new Render database and running both workflows.
- **Keys:** if a staging key leaks, rotate it in Vercel (and GitHub), then redeploy. `STAGING_ACCESS_TOKEN` must change in all four projects together; changing `JWT_KEYS` signs everyone out.
- **Turning staging off:** pause the four projects (**Settings → General → Pause Project**) and delete the Render database.

## 7. What staging does not do

- Take a real payment, collect card details, or move money.
- Accept a real merchant document, or run ClamAV (no approved host).
- Send email, SMS or phone push.
- Show its data to the public, or present it as real marketplace activity.
- Serve as production: Render Free has no backups and expires.

The Render Free staging database expires every 30 days. To replace it, see [STAGING_DB_REPLACEMENT.md](STAGING_DB_REPLACEMENT.md).
