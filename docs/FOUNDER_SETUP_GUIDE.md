# Founder setup guide

Click-by-click steps to prepare private staging using **only the accounts you already have**: Vercel, GitHub and Render. No new platform, account, subscription or card is needed ([ADR-0041](adr/0041-five-approved-platforms.md)). Revised 30 November 2026.

## What you can do now, and what is blocked

| You can do now (no deployment, no cost)                                  | Blocked until a decision                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Step 1: confirm the Vercel plan                                          | **Deploying staging** (Part B): needs your final staging authorization                            |
| Step 2: turn on Vercel Spend Management                                  | **Production database:** Render Free expires after 30 days and has no backups; none is authorized |
| Step 3: create the Render Free staging database                          | **Malware scanner host** for merchant documents (CLAMAV_HOSTING_REVIEW §5)                        |
| Steps 4 and 5: the GitHub staging environment and its secrets            | **Real payments:** needs a regulated payment provider, which is outside the five platforms        |
| Step 6: create the private backup repository (backups stay switched off) | **Email or phone push** for sign-up codes and notices: in-app only until a provider is authorized |
| Read the design handoff and choose a visual direction                    | **Legal and tax sign-off**, pilot launch, app stores and a domain                                 |

**You do not need to connect GitHub to Render.** JAYS runs nothing on Render except the free database. GitHub reaches it only through the `STAGING_DATABASE_URL` secret, so there is no Render service, deploy hook or GitHub app to install.

**Before you start**

- **Never paste a key into a chat**, an email or a document. Keys go only into Vercel's environment variables and GitHub secrets, as described below. If a key is ever exposed, delete it where it was created and make a new one.
- **Never add a payment method, start a trial or upgrade a plan** while following this guide. The only paid account involved is your existing Vercel Pro subscription. If any screen asks for a card to continue, stop and ask.
- **Nothing is deployed until you say so.** Part A prepares everything without deploying. Part B (creating the Vercel projects) deploys staging, so do it only once you give the final staging authorization.
- **Random secrets:** run `node scripts/staging/generate-secrets.mjs` on your own computer (from a copy of the repository). It prints new values to your screen only. Paste each one straight into Vercel or GitHub.
- Screens change from time to time. If a button has a slightly different name, look for the nearest match; the variable names below are exact.

## What you will set up

| Account | What it does for JAYS                                                                           | Plan         | Extra cost                                                      |
| ------- | ----------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------- |
| Vercel  | Hosts the API, business portal, admin console and customer web app; private file storage (Blob) | Existing Pro | AED 0, within the monthly credit, protected by Spend Management |
| Render  | The staging PostgreSQL database (fictional data only)                                           | Free         | AED 0                                                           |
| GitHub  | Code, CI, staging migration and demo-data workflows, the private backup repository              | Free         | AED 0                                                           |

Not needed and **not to be created**, even on free plans: Supabase, Stripe, Resend, Firebase, Oracle Cloud, AWS, Google Cloud, Microsoft Azure, Twilio, Cloudflare, MongoDB Atlas, Neon, Railway, Upstash, Redis cloud hosting, Sentry, any maps, email, SMS, analytics, sign-in or monitoring service, a domain, or App Store and Google Play accounts.

---

## Part A: prepare (nothing is deployed)

### Step 1. Confirm your Vercel plan (2 minutes)

1. Go to **vercel.com** and sign in.
2. In the top-left team menu, choose your team (**elevationaddi's projects**).
3. Click **Settings** (top bar), then **Billing** (left menu).
4. Check that the plan says **Pro**. Staging needs Pro: Hobby runs cron jobs at most once a day and does not cover commercial use. If it says Hobby, stop here and tell the team: upgrading is a cost decision for you.
5. Click **Usage** (top bar) and note how much of the monthly credit the existing project already uses. Staging shares it.

### Step 2. Turn on Vercel Spend Management (3 minutes)

This makes sure usage can never become an unapproved charge.

1. Still in **Settings → Billing**, scroll to **Spend Management**.
2. Switch it **on**.
3. Enter a low **spend amount** (for example the amount of your included monthly credit).
4. Tick the notification thresholds (50%, 75% and 100%) so you get emails.
5. Turn on **Pause production deployment**. When the amount is reached, Vercel pauses the projects instead of charging more. (In the staging projects, "production" is staging.)
6. Click **Save**.

### Step 3. Create the Render staging database (5 minutes)

1. Go to **dashboard.render.com** and sign in with your existing Render account.
2. Click **+ New** (top right), then **Postgres**.
3. Fill in:
   - **Name:** `jays-staging`
   - **Database:** `jays`
   - **User:** `jays`
   - **Region:** **Frankfurt (EU Central)** or **Singapore**. Note which one; the Vercel function region should match (step 7).
   - **PostgreSQL Version:** **17**
4. Under the plan options, choose **Free**. Do not choose any paid instance type, and **do not add a payment method**.
5. Click **Create Database**. Wait until the status shows **Available**.
6. On the database page, find **Connections** (or click **Connect** → **External**) and keep this page open. You will copy the **External Database URL** in step 6. It contains the password: never paste it anywhere except the places named below.
7. Write down the **expiry date** Render shows for the free database (30 days after creation). Staging must be rebuilt before then ([STAGING.md](STAGING.md), "Monthly rebuild").

Render does **not** need access to your GitHub: nothing is deployed on Render, only the database lives there. If Render offers to connect GitHub, you can skip it. Leave **Access Control** at its default, because GitHub's and Vercel's addresses change; the connection is protected by the password and TLS.

### Step 4. Create the GitHub staging environment (5 minutes)

1. Go to **github.com/Elevationaddi/jays-app**.
2. Click **Settings** (top bar of the repository), then **Environments** (left menu), then **New environment**.
3. Name it `staging` and click **Configure environment**.
4. Tick **Required reviewers**, add yourself, and click **Save protection rules**. Every staging workflow run will then wait for your approval.
5. (GitHub Free offers environments only for public repositories. `jays-app` is public today. If it is ever made private, the team will move these secrets to repository secrets.)

### Step 5. Add the GitHub staging secrets (10 minutes)

On the `staging` environment page, under **Environment secrets**, click **Add environment secret** for each row. First run `node scripts/staging/generate-secrets.mjs` on your computer and keep its output on screen (it is also needed in step 7, so do steps 5 and 7 in one sitting, or run it once and paste into both places before closing the terminal).

| Secret name                      | Value                                                                                                                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STAGING_DATABASE_URL`           | Render's **External Database URL**, with `?sslmode=require` added at the very end                                                                                                                           |
| `STAGING_MFA_ENCRYPTION_KEY`     | the `MFA_ENCRYPTION_KEY` value from the script                                                                                                                                                              |
| `STAGING_STORAGE_SIGNING_SECRET` | the `STORAGE_SIGNING_SECRET` value from the script                                                                                                                                                          |
| `STAGING_BLOB_READ_WRITE_TOKEN`  | added in Part B, step 8 (the Blob store does not exist yet)                                                                                                                                                 |
| `DEMO_CREDENTIALS_PASSPHRASE`    | a new passphrase of at least 20 characters from your password manager. Because the repository is public, the encrypted credentials file is visible to signed-in GitHub users for one day, so make this long |

Under **Environment variables**, click **Add environment variable**: name `STAGING_API_PUBLIC_URL`, value `https://jays-staging-api.vercel.app/v1` (correct it in Part B if Vercel gives the project a different address).

### Step 6. Prepare the private backup repository (20 minutes, stays switched off)

Backups are built but **switched off** until you approve the final configuration.

1. On github.com, click **+** (top right) → **New repository**.
2. **Owner:** Elevationaddi. **Name:** `jays-backups`. Choose **Private**. Leave "Add a README" unticked. Click **Create repository**.
3. Click **uploading an existing file**, and upload `README.md` and `.gitignore` from `infra/backup/backup-repo/` in jays-app. Click **Commit changes**.
4. Click **Add file → Create new file**, type the name `.github/workflows/backup.yml`, paste the contents of `infra/backup/backup-repo/.github/workflows/backup.yml`, and click **Commit changes**.
5. On your own computer, install `age` (open source) and create **three** key pairs:
   `age-keygen -o jays-backup-key.txt`, `age-keygen -o jays-media-key.txt`, `age-keygen -o jays-documents-key.txt`.
   Save each whole file in your password manager and on an encrypted USB drive. **Never upload these files to GitHub.** Only the line `# public key: age1…` from each goes to GitHub.
6. In `jays-backups`, open **Settings → Secrets and variables → Actions**:
   - **Secrets** tab, **New repository secret**: `BACKUP_DATABASE_URL` (the Render External Database URL with `?sslmode=require`), `BACKUP_AGE_RECIPIENT` (database public key), `BACKUP_MEDIA_AGE_RECIPIENT`, `BACKUP_DOCUMENTS_AGE_RECIPIENT` (the other two public keys). Add `BLOB_READ_WRITE_TOKEN` after Part B.
   - **Variables** tab, **New repository variable**: `JAYS_SCRIPTS_COMMIT` (the team gives you the commit to use), `PG_MAJOR` = `17`.
   - Do **not** add `BACKUPS_ENABLED` or `FILE_BACKUPS_ENABLED` yet. Without them every scheduled run is skipped.
7. Full details, the monthly restore check and the offline copy: `infra/backup/backup-repo/README.md`.

---

## Part B: create staging (only after your final staging authorization)

Creating a Vercel project deploys it straight away, which is why this part waits for your go-ahead.

### Step 7. Create the four Vercel projects from GitHub (20 minutes)

For each row of the table, do the following.

1. On vercel.com, click **Add New…** (top right) → **Project**.
2. Under **Import Git Repository**, find `Elevationaddi/jays-app` and click **Import**. If it is not listed, click **Adjust GitHub App Permissions**, choose **Only select repositories**, pick `jays-app`, and click **Save**. (This connects GitHub to Vercel for this one repository only.)
3. **Project Name:** as in the table. **Framework Preset:** as in the table. **Root Directory:** click **Edit**, choose the folder in the table, click **Continue**.
4. Open **Environment Variables** and add the variables for that project from [STAGING.md](STAGING.md), section 2 (copy the names exactly; paste the generated values from step 5's script output; tick **Sensitive** where offered).
5. Click **Deploy**.

| Project name            | Framework preset | Root directory  |
| ----------------------- | ---------------- | --------------- |
| `jays-staging-api`      | Other            | `apps/api`      |
| `jays-staging-business` | Next.js          | `apps/business` |
| `jays-staging-admin`    | Next.js          | `apps/admin`    |
| `jays-staging-web`      | Other            | `apps/customer` |

Then, in each project:

- **Settings → Deployment Protection:** for the business, admin and web projects, set **Vercel Authentication** to **Standard Protection**. For `jays-staging-api`, turn Vercel Authentication **off** (the API checks its own access header). Do **not** buy Password Protection.
- **Settings → Functions** (API project only): set **Function Region** to Frankfurt (`fra1`) or Singapore (`sin1`), matching the Render database.
- Note each project's `https://…vercel.app` address. Put them into the API's `CORS_ORIGINS`, `ADMIN_WEB_URL` and `BUSINESS_WEB_URL`, and correct `STAGING_API_PUBLIC_URL` in GitHub if the API address differs.

### Step 8. Create the private Blob store (5 minutes)

1. On vercel.com, click **Storage** (top bar) → **Create Database** (or **Create**) → **Blob**.
2. **Name:** `jays-staging-files`. Choose **Private** access. Click **Create**.
3. Click **Connect Project**, choose **`jays-staging-api` only**, environment **Production**, and confirm. Vercel adds `BLOB_READ_WRITE_TOKEN` to that project automatically. Do not connect it to the portals or the web app.
4. Copy the token from the store's page (the `.env.local` snippet or the token shown under the store's settings) and add it as the GitHub secret `STAGING_BLOB_READ_WRITE_TOKEN` (step 5), and later as `BLOB_READ_WRITE_TOKEN` in `jays-backups` if you switch file backups on.
5. In `jays-staging-api`, open **Deployments**, click **⋯** on the latest one → **Redeploy**, so the API picks up the token and the address changes.

### Step 9. Migrate the database and load the demo data (10 minutes)

1. In `jays-app` on GitHub, click **Actions**.
2. Choose **Staging: migrate database** → **Run workflow**, type `staging`, click **Run workflow**. Open the run and click **Review deployments → Approve** (your required-reviewer check). Wait for the green tick.
3. Choose **Staging: load demonstration data** → **Run workflow**, type `fictional-demo-data`, run and approve it.
4. When it finishes, open the run, scroll to **Artifacts**, and download **demo-credentials-encrypted** (a zip holding `demo-credentials.json.gpg`). It expires after one day.

### Step 10. Demo access and checks

1. Decrypt the credentials file on your computer: `gpg --decrypt demo-credentials.json.gpg > demo-credentials.json` and enter your passphrase. Move the accounts into your password manager, then delete both files.
2. The file lists a demo **customer**, **product business**, **service business**, **hybrid business**, and one **admin** for each role, each with its own password. Admins also get an authenticator secret: add it to your authenticator app with the `otpauth://` link.
3. Open the web, business and admin addresses (Vercel asks you to sign in first, because of Standard Protection), and sign in with the demo accounts.
4. Work through the checks in [STAGING.md](STAGING.md), section 4: simulated payment, simulated decline, refund, booking with the demo promotion code, "Use my location", and an assisted sign-up code issued from **Admin → Customers**.
5. To invite a real tester, add their email to `SIGNUP_ALLOWLIST` in `jays-staging-api` and redeploy. When they sign up, the app says to contact support for the code; issue it from the admin console.

---

## Monthly: rebuild the Render database (5 minutes)

Render deletes a free database 30 days after creation (plus 14 days of grace). Before the expiry date: create a new free database (step 3), update `DATABASE_URL` in `jays-staging-api` and `STAGING_DATABASE_URL` in GitHub, redeploy the API, and run both workflows again (step 9). The demo data is fictional, so nothing real is lost.

## Do not upgrade

- **Vercel:** do not add seats, raise the spend amount, or buy add-ons (Password Protection, extra regions) without asking.
- **Render:** stay on Free. Never add a card or choose a paid database or web service.
- **GitHub:** no paid plan, Actions spending limit or extra storage.
- **No other platform:** do not sign up for Supabase, Stripe, Resend, Firebase, Oracle, AWS, Google Cloud, Azure, Cloudflare, Neon, Railway, Upstash, Sentry or anything else, even if a screen suggests it.

## Decisions only you can make later

- **Final staging authorization** (Part B).
- **Production database, malware scanner host, payment provider and email provider:** each is a production blocker that needs a provider outside today's five platforms, or a paid plan. See [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) and [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).
- **Backups:** switching on `BACKUPS_ENABLED=true` and then `FILE_BACKUPS_ENABLED=true` in `jays-backups`.
- **Commercial defaults** in [FOUNDER_DECISIONS.md](FOUNDER_DECISIONS.md) (promotion code rules, commission on discounted prices).
- **Pilot:** the business list, branding and the launch go-ahead; live payments and tax rules after professional review.
- **App stores and a domain:** accounts outside the five platforms.
