# Founder setup guide

Step-by-step instructions for the accounts JAYS needs. Every account here is free, or one you already have, except Stripe, which charges only per payment and stays in **test mode**.

**Before you start**

- **Never paste a key into a chat**, an email or a document. Keys go only into Vercel's environment variables, as described below. If a key is ever exposed, delete it in the provider's dashboard and create a new one.
- **Never add a payment method, start a trial or upgrade a plan** while following this guide. The only exception is your existing Vercel subscription. If a screen asks for a card to continue, stop and ask.
- The variable names below match the code. The file `.env.example` in the repository and [STAGING.md](STAGING.md) are the final reference.
- **Staging first.** You approved a private staging environment (28 November 2026). Create the **staging** accounts and projects first: [STAGING.md](STAGING.md) is the order to follow. Production accounts wait for your later approval.
- **Random secrets:** run `node scripts/staging/generate-secrets.mjs` on your own computer. It prints new values to your screen only. Paste them straight into Vercel.

## Which accounts you need now, and which can wait

The visual design comes next, and the app can be designed from the screenshots and documents in `docs/design-handoff/` without any new account. Accounts are needed only to put the current build on private staging and to test real providers.

| Provider                    | Why JAYS needs it                                                                                        | Plan                                                        | When                                                                                                                                                                                                                                                                                                     | If the free allowance runs out                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Vercel**                  | Hosts the API, business portal, admin console and web app                                                | Your existing plan (Pro needed for commercial use and cron) | **Now**, but only the spending controls (section 1, step 3). Projects are created when you approve the staging deployment                                                                                                                                                                                | Usage beyond the included credit is billed unless spend management pauses the projects. Pausing takes the site offline; nothing is charged beyond your limit |
| **Supabase**                | Database and private file storage                                                                        | Free (2 projects)                                           | **Now** for staging (`jays-staging`). The production project can wait                                                                                                                                                                                                                                    | Not billed: a Free project is restricted when it passes 500 MB database, 1 GB storage or 5 GB egress, and pauses after a week without activity               |
| **Stripe**                  | Card payments and payouts, in test mode                                                                  | No plan; fees per live payment only (test mode is free)     | **Now**, test mode only. Card entry on checkout and booking is built (ADR-0040) and has only been tested with Stripe faked; your test keys let it be checked against Stripe for real                                                                                                                     | Not applicable: test mode never charges. Live payments need your approval                                                                                    |
| **GitHub**                  | Code, CI, staging migration and demo-data workflows; a separate private repository for encrypted backups | Free                                                        | **Now**: the `staging` environment and its secrets (section 6). The backup repository can be prepared now, but backups stay switched off until you approve the final configuration                                                                                                                       | Actions stop for the month when the free minutes are used up (no card on file, so no charge). Backups use about 90 of the 2,000 free minutes a month         |
| **Resend**                  | Email (verification codes, receipts, notifications)                                                      | Free: 100 a day, 3,000 a month                              | **After design.** It needs a verified domain, and buying one needs your approval. Until then staging shows codes in its log                                                                                                                                                                              | Sending stops until the next day or month. JAYS stops non-essential email at 80 a day to keep sign-in codes working                                          |
| **Firebase**                | Push notifications on phones                                                                             | Spark (no cost)                                             | **After design**, when there are test builds of the mobile app                                                                                                                                                                                                                                           | Sending push stays free on Spark. Never upgrade to Blaze                                                                                                     |
| **Render**                  | Nothing. It was assessed for the malware scanner and is not suitable                                     | Free                                                        | **Not needed. Do not create an account.** ClamAV needs about 1 GB of memory to load its signatures (measured: 970 MB, 1.9 GB while updating) and Render Free gives 512 MB; free services also sleep after 15 minutes and keep no disk ([CLAMAV_HOSTING_REVIEW.md](CLAMAV_HOSTING_REVIEW.md), section 3a) | —                                                                                                                                                            |
| **Domain**                  | Email sending and final web addresses                                                                    | Annual registrar fee                                        | **After design and branding** (section 8); needs your approval                                                                                                                                                                                                                                           | —                                                                                                                                                            |
| **Apple and Google stores** | Publishing the mobile apps                                                                               | Store fees                                                  | **Later** (section 9); needs your approval                                                                                                                                                                                                                                                               | —                                                                                                                                                            |

Each section below says how to create the account, where its keys go (only into Vercel or GitHub, never chat), how to avoid paid upgrades and how to check it works.

## 1. Vercel (you already have it)

1. Sign in at https://vercel.com.
2. Open **Settings → Billing** and note your plan (Hobby or Pro). JAYS needs **Pro**: it allows commercial use, cron jobs every minute and longer function times. Tell the team which plan you are on. The team's Vercel connector can see your team ("elevationaddi's projects") and its one existing project, but not the plan or the billing settings.
   - Also look at **Usage**: staging shares the included usage with your existing project `elevation-platform`.
3. **Turn on spend protection now.**
   - Go to **Settings → Billing → Spend Management**.
   - Set a low monthly amount, for example the $20 included credit.
   - Turn on the email alert.
   - Turn on **"Pause production deployment"** when the amount is reached.

   This stops unexpected charges.

4. **Staging projects:** once the plan and spending controls are confirmed, the four staging projects are created as described in [STAGING.md](STAGING.md), step 1:
   - Vercel Authentication (free Standard Protection) is on for the business portal, the admin console and the web app;
   - **Password Protection** is a paid add-on: do not turn it on.
5. **Do not create production projects yet.** They need your separate approval.

## 2. Supabase: database and file storage (Free)

You will create **two** projects: one for staging and one for production. Supabase Free allows two.

1. Go to https://supabase.com and sign up with your work email (GitHub sign-in also works).
2. Create an organisation and choose the **Free** plan. Do not add a card.
3. Click **New project**:
   - **Name:** `jays-staging`
   - **Database password:** use the generator, then store it in your password manager.
   - **Region:** **South Asia (Mumbai)**. There is no UAE region. Data stored outside the UAE is a legal point on the review checklist.
4. Repeat for `jays-production`.
5. In each project, open **Project Settings → Database → Connection string**. You need two values:
   - **Transaction pooler** (port 6543): this becomes `DATABASE_URL`.
   - **Session pooler** (port 5432): this becomes `DATABASE_DIRECT_URL`, used only for migrations and backups. Do **not** use the "Direct connection" string: on the Free plan it is IPv6-only, and GitHub Actions and Vercel only speak IPv4. The session pooler's user name looks like `postgres.<project-ref>` and its host like `aws-0-ap-south-1.pooler.supabase.com`; copy it from the **Connect** dialog rather than typing it.
6. In each project, open **Project Settings → API**. Copy the **Project URL** (`SUPABASE_URL`) and the **service_role** key (`SUPABASE_SERVICE_ROLE_KEY`).
   - The service role key bypasses all security. It goes **only** into the API project's server-side variables in Vercel, never into a mobile app or a public website.
7. **Storage:** in each project, open **Storage → New bucket**.
   - **Name:** `jays-files`. Leave **Public bucket** switched **off**.
   - Under the bucket's settings, set **File size limit** to `10 MB` and **Allowed MIME types** to `application/pdf, image/jpeg, image/png, image/webp`. The API checks every file anyway; this is a second guard.
   - Do not create public buckets. In Vercel (step 7), set `STORAGE_PROVIDER=supabase` and `STORAGE_BUCKET=jays-files` on the API project.
8. **Malware scanner (needed before production):**
   - Uploaded files are scanned by ClamAV, which is free and open source but needs a computer that stays on. It cannot run on Vercel or Supabase.
   - Where it runs is your decision. The options are in `docs/adr/0032-supabase-storage-and-malware-scanning.md`. Do not sign up for anything for it until you have chosen.
   - Once it runs, set `MALWARE_SCANNER=clamav`, `CLAMAV_HOST`, `CLAMAV_PORT` and `CLAMAV_TLS=true` on the API project. Production will not start without it. Staging can use `MALWARE_SCANNER=mock` until then.
   - The review of every no-cost hosting option is in [CLAMAV_HOSTING_REVIEW.md](CLAMAV_HOSTING_REVIEW.md). Its finding: no reliable no-cost production host exists today, so the production blocker stays. On staging, document uploads are switched off (`DOCUMENT_UPLOADS=disabled`).
9. **Free projects pause after a week with no activity.** Staging may pause. Restore it from the dashboard when needed. Production will have regular traffic during the pilot.

## 3. Resend: email (Free)

1. Go to https://resend.com and sign up. Stay on the **Free** plan, which allows 100 emails a day and 3,000 a month.
   - **A domain is needed.** Without a verified domain, Resend only delivers to your own sign-up address. Buying a domain needs your approval (section 8).
   - Until a domain exists, staging keeps `NOTIFY_PROVIDER=mock`, and codes appear in the staging API log.
2. **Add your domain:**
   - Go to **Domains → Add Domain** and enter the domain JAYS will send from, for example `mail.yourdomain.ae`.
   - Resend shows DNS records (SPF, DKIM, and optionally DMARC). Add them where your domain's DNS is managed (your registrar, or Vercel if the domain is on Vercel).
   - Wait until the domain shows **Verified**.
3. **Create the API keys:**
   - Go to **API Keys → Create API Key**.
   - Choose **Sending access** only, and restrict the key to your domain.
   - Create one key for staging and one for production. Each key is shown once: put it straight into Vercel (step 7).
4. The sender address becomes `EMAIL_FROM`, for example `JAYS <no-reply@mail.yourdomain.ae>`.
5. Set `NOTIFY_PROVIDER=resend`. JAYS counts its own email and stops non-essential email at 80 a day (80% of the allowance), keeping the rest for sign-in codes. Leave `EMAIL_DAILY_LIMIT` and `EMAIL_MONTHLY_LIMIT` at their defaults (100 and 3,000), which match the Free plan.
6. There is no SMS. With Resend, customers sign up and reset passwords with an email address only.

## 4. Stripe: payments (test mode only)

1. Go to https://dashboard.stripe.com/register and create an account with **United Arab Emirates** as the country.
2. Keep the **Test mode** switch on. Do not complete "Activate payments". Live payments need your separate approval later.
3. **Turn on Connect:**
   - In test mode, open **Connect → Get started**.
   - Choose the **platform/marketplace** option.
   - Where Stripe asks who handles pricing, choose **"Stripe handles pricing for your users"**. This option has no platform fees; the other option adds AED 7.50 per active merchant each month plus a fee per payout.
   - If Stripe says a UAE marketplace configuration is not available, stop and tell the team.
4. **Copy the test keys:** go to **Developers → API keys**.
   - The **Secret key** starts with `sk_test_`. It becomes `PSP_API_KEY`.
   - The **Publishable key** starts with `pk_test_`. It becomes `PSP_PUBLISHABLE_KEY`.
   - JAYS refuses to start with a live key (`sk_live_` or `pk_live_`), so a mistake here cannot take a real payment.
5. **Add the webhooks:** this is done after the first staging deployment, because it needs the staging address. Use API version `2024-06-20` for both, so the events match what JAYS reads.
   - Go to **Developers → Webhooks → Add endpoint**.
   - **URL:** `https://<staging API address>/v1/webhooks/payments`.
   - **Events:** `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `refund.created`, `refund.updated`, `refund.failed`, `transfer.created` and `transfer.reversed`.
   - Copy the **Signing secret** (`whsec_…`). It becomes `PSP_WEBHOOK_SECRET`.
   - Add a **second endpoint** with the same URL, and choose **Events on Connected accounts**. Select `account.updated`. Its signing secret becomes `PSP_CONNECT_WEBHOOK_SECRET`.
6. Set `PSP_PROVIDER=stripe`. Production stays switched off for payments until you approve going live.
7. **Check it with the team:** businesses open **Finance → Set up payouts with Stripe** in the business portal. In test mode Stripe accepts its documented test details, so no real identity or bank account is needed.

## 5. Firebase: push notifications (Spark, no cost)

1. Go to https://console.firebase.google.com and click **Add project**.
   - Name the staging project `jays-staging`. Production later gets its own, `jays`.
   - Google Analytics is optional; you can turn it off.
2. Stay on the **Spark** plan. **Never** click "Upgrade" to Blaze.
3. **Add the apps:**
   - **Android:** click **Add app → Android** with the provisional package name `ae.jays.customer` (question 7: provisional, not registered in any store), and download `google-services.json`.
   - **iOS:** click **Add app → Apple** with the bundle ID `ae.jays.customer`, and download `GoogleService-Info.plist`.
   - Adding an app in Firebase registers nothing with Apple or Google, and costs nothing.
   - Both files are needed only for building the mobile apps. Send them to the team through a shared private folder, not chat.
4. **Create the server key:**
   - Go to **Project settings → Service accounts → Generate new private key**.
   - This downloads a JSON file. Its whole content becomes `FCM_SERVICE_ACCOUNT_JSON`, set only on the API project in Vercel.
   - Set `PUSH_PROVIDER=fcm`. Keep the project on **Spark**: sending push messages is free there.
5. **Android test builds with push:** the team builds the app with `EXPO_PUBLIC_PUSH_ENABLED=true` and `GOOGLE_SERVICES_JSON` pointing at the downloaded `google-services.json` (ADR-0039). The file is never committed to GitHub.
6. **iOS push:** not available yet. It needs the Firebase iOS SDK added to the app (planned) and an APNs key from your Apple Developer account (see section 9), uploaded under **Project settings → Cloud Messaging → Apple app configuration**.
7. **How to check:** in a test build, open **Account → Notifications** and tap **Allow notifications**. The status changes to "On", and the device appears in the team's check of registered devices.

## 6. GitHub: staging workflows (and backups later)

**Staging migrations and demonstration data** run from two manual workflows in GitHub Actions (free).

1. In the repository, open **Settings → Environments → New environment** and name it `staging`.
2. Under **Environment secrets**, add:
   - `STAGING_DATABASE_DIRECT_URL`: the staging **Session pooler** connection string (step 2.5, port 5432; not the IPv6-only direct connection);
   - `STAGING_MFA_ENCRYPTION_KEY`: the same value you gave the staging API's `MFA_ENCRYPTION_KEY`;
   - `STAGING_SUPABASE_URL` and `STAGING_SUPABASE_SERVICE_ROLE_KEY`: the same values you gave the staging API;
   - `DEMO_CREDENTIALS_PASSPHRASE`: a long passphrase from your password manager. It encrypts the file of demo account passwords.
3. Run them from the **Actions** tab: [STAGING.md](STAGING.md), step 3.

**Backups (prepare now, keep switched off).** You approved a separate private GitHub repository for encrypted backups (29 November 2026). Production backups stay **off** until you approve the final configuration. The full steps are in [infra/backup/backup-repo/README.md](../infra/backup/backup-repo/README.md); in short:

1. Create a **private** repository, for example `jays-backups`, and copy the template folder `infra/backup/backup-repo/` into it.
2. **On your own computer** (never in a chat or a cloud session), install `age` and run `age-keygen -o jays-backup-key.txt`. Keep the whole file in your password manager and on one encrypted USB drive. Only the line `# public key: age1...` goes to GitHub. Losing the private key loses every backup.
3. In Supabase's SQL editor, create the read-only role from [DEPLOYMENT.md](DEPLOYMENT.md), "Backups", with a generated password.
4. In the backup repository, **Settings → Secrets and variables → Actions**:
   - secret `BACKUP_DATABASE_URL`: the **Session pooler** connection string with user `jays_backup.<project-ref>`;
   - secret `BACKUP_AGE_RECIPIENT`: the `age1...` public key;
   - variables `JAYS_SCRIPTS_COMMIT` (the team gives you the commit) and `PG_MAJOR` (shown in Supabase).
5. **Do not set** the variable `BACKUPS_ENABLED`. Without it the daily job does nothing. Setting it to `true` is the switch, and it waits for your approval.
6. **Check:** run the workflow by hand; it should say the job was skipped. After approval, a run creates a dated release with an encrypted `.dump.age` file and its checksum, and a failure opens an issue that GitHub emails to you.

Never put an unencrypted dump, personal information, a private key or a password in a file or commit.

Do not add a payment method to GitHub to get more Actions minutes.

## 7. Adding keys in Vercel

When the team asks, after the projects exist:

1. Open the project in Vercel (for example `jays-api`).
2. Go to **Settings → Environment Variables**.
3. Add each key:
   - **Name:** the variable name, for example `PSP_API_KEY`.
   - **Value:** paste the key.
   - **Environments:** in the **staging** projects (`jays-staging-…`), tick **Production**. In those projects, "Production" is staging, because cron jobs only run there (ADR-0035). The real production projects come later. Staging and production must use different keys and different Supabase projects.
   - Mark it **Sensitive**.
4. Save, then ask the team to redeploy.

| Variable                                                                                  | Project                        | Where it comes from                                                           |
| ----------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                            | API                            | Supabase transaction pooler (step 2.5)                                        |
| `DATABASE_DIRECT_URL`                                                                     | API (migrations)               | Supabase session pooler, port 5432 (step 2.5)                                 |
| `SUPABASE_URL`                                                                            | API                            | Supabase Project URL (step 2.6)                                               |
| `SUPABASE_SERVICE_ROLE_KEY`                                                               | API                            | Supabase service role key (step 2.6)                                          |
| `EMAIL_KEY`, `EMAIL_FROM`                                                                 | API                            | Resend (step 3)                                                               |
| `PSP_API_KEY`                                                                             | API                            | Stripe test secret key (step 4.4)                                             |
| `PSP_WEBHOOK_SECRET`                                                                      | API                            | Stripe webhook signing secret (step 4.5)                                      |
| `PSP_CONNECT_WEBHOOK_SECRET`                                                              | API                            | Stripe Connect webhook signing secret (step 4.5)                              |
| `PSP_PUBLISHABLE_KEY`                                                                     | API                            | Stripe test publishable key (step 4.4)                                        |
| `BUSINESS_WEB_URL`                                                                        | API                            | The business portal's address, for Stripe's return links                      |
| `FCM_SERVICE_ACCOUNT_JSON`                                                                | API                            | Firebase service account (step 5.4)                                           |
| `NOTIFY_PROVIDER`, `PUSH_PROVIDER`                                                        | API                            | `resend` (step 3.5) and `fcm` (step 5.4)                                      |
| `CRON_SECRET`                                                                             | API                            | A random value you generate (Vercel sends it with each cron call)             |
| `RATE_LIMIT_STORE=postgres`, `SCHEDULERS=off`, `DB_POOL_MAX=3`, `TRUST_PROXY_HOPS=1`      | API                            | Fixed values for Vercel (docs/DEPLOYMENT.md)                                  |
| `STORAGE_PROVIDER=supabase`, `STORAGE_BUCKET=jays-files`                                  | API                            | Fixed values once the bucket exists (step 2.7)                                |
| `EXPO_PUBLIC_API_URL`                                                                     | Web                            | The API's address (not a secret)                                              |
| `JWT_KEYS`, `OTP_SECRET`, `MFA_ENCRYPTION_KEY`, `STORAGE_SIGNING_SECRET`, `METRICS_TOKEN` | API                            | Random values the team's script generates for you. Never reuse the local ones |
| `API_URL`                                                                                 | Business, admin                | The API's address                                                             |
| `STAGING_ACCESS_TOKEN`                                                                    | API, business, admin (staging) | Generated. Web: `EXPO_PUBLIC_STAGING_ACCESS_TOKEN` (same value)               |
| `SIGNUP_MODE=allowlist`, `SIGNUP_ALLOWLIST`, `DOCUMENT_UPLOADS=disabled`                  | API (staging)                  | Fixed values, plus your testers' emails ([STAGING.md](STAGING.md))            |
| `APP_ENV=staging` / `EXPO_PUBLIC_APP_ENV=staging`                                         | All staging projects           | Shows the demonstration-data notice and turns on the staging rules            |

## 8. Domain

1. Decide the domain (for example `jays.ae`) and register it with any registrar. This is an annual registrar fee and needs your approval.
2. **Connect it to Vercel:**
   - In each Vercel project, open **Settings → Domains → Add**.
   - Use, for example:
     - `api.yourdomain` for the API;
     - `business.yourdomain` for the business portal;
     - `admin.yourdomain` for the admin console;
     - the main domain for the customer website.
   - Vercel shows the DNS records to add.
3. Use a subdomain such as `mail.yourdomain` for Resend (step 3), so email reputation is kept apart from the website.

## 9. Mobile stores (later, phase 11)

- **Apple Developer Program:** annual fee. Enrol at https://developer.apple.com/programs/.
- **Google Play Console:** one-time fee. Register at https://play.google.com/console.
- These are official store fees, not software subscriptions. Both need your approval before you pay.

## 10. Checking staging

After the team deploys staging with your approval:

1. **Customer website:** open it. Switch between English and Arabic, and check the layout flips right to left.
2. **Sign-up email:** sign up with your own email. The verification email should arrive from your Resend domain.
3. **Test payment:** not possible yet. The checkout and booking screens only have the local mock payment step; the Stripe card-entry screens are the next piece of work and need your Stripe test keys (section 4). Once they exist, you will buy a test product with Stripe's test card `4242 4242 4242 4242` (any future date, any CVC), see the order as paid, and find the payment in Stripe's **test** dashboard. Payout onboarding for businesses (**Finance → Set up payouts with Stripe**) can already be checked in test mode.
4. **Booking:** book a test appointment. The confirmation appears in the app and by email.
5. **Admin console:** sign in with your authenticator app. Check that the usage card shows database, storage and email use.
6. **Push:** with a test build of the mobile app, allow notifications. A test order update should arrive as a push message.

## 11. Do not upgrade

- **Vercel:** do not add seats or raise the spend limit without asking.
- **Supabase:** stay on Free. No Pro, compute add-ons or point-in-time recovery.
- **Resend:** stay on Free. Do not enable overages.
- **Firebase:** stay on Spark, never Blaze.
- **Stripe:** do not activate live payments, Instant Payouts or the "you handle pricing" option.
- **GitHub:** no paid plan, Actions spending limit or extra storage.
- **Render:** no account is needed. If one is ever created, never add a card (a card on file turns free-tier overages into charges).

## 12. Actions that need your approval later

- **Deployment:** the first staging deployment, and any production deployment.
- **Live payments:** activating them, and choosing who bears card fees.
- **Paid upgrades:** any paid plan or upgrade, for example when the pilot outgrows a free tier. See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).
- **Malware scanning:** where the scanner runs (a production blocker; Render Free was assessed against local ClamAV measurements and rejected; it was not deployed).
- **Backups:** switching on production backups (`BACKUPS_ENABLED=true`) after you approve the final configuration.
- **Pilot:** the list of pilot businesses, and launching the pilot.
- **Professional sign-offs:** legal approval of documents and tax approval of VAT rules, both by appointed professionals.
- **Store fees:** paying the store registration fees.
