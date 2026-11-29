# Infrastructure costs

Every external dependency JAYS uses or may need, what it costs, its limits, and when the founder must approve something.

**Mandatory rule (29 November 2026, [ADR-0041](adr/0041-five-approved-platforms.md)):** only Claude, ChatGPT, Vercel, GitHub and Render. Claude, ChatGPT and Vercel are the only paid subscriptions; GitHub and Render stay on their free plans. **Extra subscription cost: AED 0.**

**How the figures were checked.**

- **Prices and limits** were read from the providers' official pages on **28 and 29 November 2026**, and each line names its source. Providers change prices: check the source again before approving anything.
- **"Not verified":** where a figure was not checked, it says so. No price is guessed.
- **Nothing is active.** No new account is registered, nothing is deployed, and no spending is switched on.

## Summary

| Need                     | Provider (approved platform)                              | Plan                | Extra cost | Production ready?                             |
| ------------------------ | --------------------------------------------------------- | ------------------- | ---------- | --------------------------------------------- |
| Hosting, cron            | Vercel                                                    | Existing Pro        | AED 0      | Yes, with a Spend Management limit            |
| Private files            | Vercel Blob (private store)                               | Existing Pro credit | AED 0      | Yes for storage; uploads wait for the scanner |
| PostgreSQL (development) | Local Docker                                              | Open source         | AED 0      | n/a                                           |
| PostgreSQL (staging)     | Render Free PostgreSQL                                    | Free                | AED 0      | **No**: expires after 30 days, no backups     |
| PostgreSQL (production)  | None authorized                                           | –                   | –          | **Blocker**                                   |
| CI, staging workflows    | GitHub Actions                                            | Free                | AED 0      | Yes                                           |
| Encrypted backups        | Separate private GitHub repository                        | Free                | AED 0      | Built, switched off                           |
| Notifications            | In-app inbox and business Alerts                          | Built in            | AED 0      | Yes; no email or phone push                   |
| Sign-up and reset codes  | Issued by support in the admin console                    | Built in            | AED 0      | **Blocker** for self-service recovery         |
| Payments                 | Simulated payment system in PostgreSQL                    | Built in            | AED 0      | **Blocker**: production refuses it            |
| Malware scanning         | ClamAV (open source)                                      | Local and CI only   | AED 0      | **Blocker**: no approved host                 |
| Image processing         | Sharp (open source) inside the API function               | Open source         | AED 0      | Yes                                           |
| Near-me lists            | Distance in SQL from branch coordinates (no maps account) | Built in            | AED 0      | Yes                                           |

## 1. Dependency register

### Vercel: hosting (existing subscription)

| Item                    | Value                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                 | Host the API (Node.js function), business portal, admin console and customer web build; run scheduled jobs (Vercel Cron); store private files in **Vercel Blob** (private store, read and written only by the API)                                                                                                                                        |
| Selected plan           | The founder's existing plan. The figures below are for **Pro**; which plan the account is on still needs confirming (setup guide, step 1)                                                                                                                                                                                                                 |
| Mandatory monthly cost  | Pro: **$20 a month** platform fee, which includes a $20 usage credit; $20 a month for each extra deploying seat                                                                                                                                                                                                                                           |
| Annual cost             | $240 for one seat (already paid as part of the existing subscription)                                                                                                                                                                                                                                                                                     |
| Transaction fees        | None                                                                                                                                                                                                                                                                                                                                                      |
| Usage limits            | Functions: 300 s by default, 800 s at most (Pro, Fluid compute); 2 GB memory by default, 4 GB at most. Request and response bodies: 4.5 MB. Cron: 100 jobs per project, at most **once a minute** on Pro (once a day on Hobby). Content delivery on Pro: 1 million requests and 1 TB transfer a month. Runtime logs kept 1 day on Pro, 1 hour on Hobby    |
| Commercial use          | Allowed on Pro. Hobby's commercial-use terms were not read in this review: use Pro for JAYS                                                                                                                                                                                                                                                               |
| Credit card             | Already on the account                                                                                                                                                                                                                                                                                                                                    |
| Automatic billing       | Usage beyond the included credit is billed. Spend management can alert and act at a threshold; new accounts are alerted at $200 per cycle by default. **Set a low spend alert and the "pause projects" action before any deployment** (setup guide)                                                                                                       |
| Region                  | Default function region is Washington, D.C. (`iad1`). Pro can use up to 5 regions. Vercel has announced a Dubai region (`dxb1`). Functions should run in the region closest to the staging database (Render Frankfurt or Singapore; choose when creating the database)                                                                                    |
| Expected pilot usage    | About 160,000 function requests and about 10 GB transfer a month (section 2). Expected to stay within the included credit; to be confirmed from the usage dashboard in staging                                                                                                                                                                            |
| Expected production use | Can exceed the $20 credit at 500 or more businesses (section 2)                                                                                                                                                                                                                                                                                           |
| Over the limit          | Overages are billed unless spend management pauses the projects; pausing takes the site offline                                                                                                                                                                                                                                                           |
| Blob storage            | Private store; every read and write needs the store token, which only the API holds. Storage, operations and transfer count against the monthly credit, then on-demand. Check current Blob rates at https://vercel.com/docs/vercel-blob/usage-and-pricing before deploying. Uploads pass through the API, so the 4.5 MB body limit sets a 4 MB file limit |
| Founder approval        | Yes, for deployment, extra seats and any spend beyond the credit                                                                                                                                                                                                                                                                                          |
| Sources (28 Nov 2026)   | https://vercel.com/docs/plans/pro-plan · https://vercel.com/docs/functions/limitations · https://vercel.com/docs/limits · https://vercel.com/docs/cron-jobs/usage-and-pricing · https://vercel.com/changelog/introducing-the-dubai-vercel-region-dxb1                                                                                                     |

### Render: staging database (Free)

| Item                   | Value                                                                                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                | PostgreSQL for **private staging with fictional data only**                                                                                                                                           |
| Selected plan          | Render Free PostgreSQL                                                                                                                                                                                |
| Mandatory monthly cost | $0. No card is needed for the free database; **do not add one**, so nothing can turn into a charge                                                                                                    |
| Usage limits           | 1 GB storage; one free database per workspace; **expires 30 days after creation**, then a 14-day grace period, then deletion; **no backups**; no connection pooling; "do not use for production"      |
| What it means          | Staging is rebuilt monthly: create a new free database, run the migrate and demo-data workflows (about five minutes). Demo data is fictional, so nothing is lost                                      |
| Render web services    | Not used. Free web services sleep after 15 minutes idle (about a minute to wake), have 512 MB memory and no persistent disk, and no free background workers or cron. Unsuitable for the API or ClamAV |
| Founder approval       | Creating the free database (setup guide, step 4); any paid Render plan would need new approval                                                                                                        |
| Sources (29 Nov 2026)  | https://render.com/docs/free · https://render.com/pricing                                                                                                                                             |

### GitHub: code, CI, staging workflows and backups (Free)

| Item                   | Value                                                                                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Purpose                | Repository and CI; the `staging` environment with encrypted secrets for the migrate and demo-data workflows; a separate **private** repository for daily encrypted database backups and weekly encrypted image and document backups (ADR-0037, switched off) |
| Selected plan          | GitHub Free                                                                                                                                                                                                                                                  |
| Mandatory monthly cost | $0                                                                                                                                                                                                                                                           |
| Usage limits           | Private repositories on Free: 2,000 Actions minutes a month (confirm on GitHub's billing page). A database backup takes about 2 to 3 minutes (about 90 minutes a month); the weekly file backups add a few minutes each. Release assets up to 2 GB each      |
| Over the limit         | Workflows stop until the next cycle (no card on file, so no charge). The staleness check then opens an issue. Never add a payment method to lift the limit without approval                                                                                  |
| Founder approval       | Yes, for any paid GitHub plan; yes, to switch backups on                                                                                                                                                                                                     |

### In-app notifications (built in, no provider)

Every notification is stored in PostgreSQL and shown in the app's inbox and the business portal's Alerts (`NOTIFY_PROVIDER=none`, `PUSH_PROVIDER=none`). No email, SMS or push provider is used, so there is no cost and no daily sending limit. Sign-up and password codes are issued by support in the admin console (ADR-0041). The limitation is that customers cannot recover an account by themselves: this is a production blocker until an email provider is approved.

### Simulated payments (built in, no provider)

The simulated payment system (`PSP_PROVIDER=mock`) keeps its intents, refunds, payouts and webhooks in PostgreSQL and works across function instances. It collects no card data and moves no money. Production refuses it. See [SIMULATED_PAYMENTS.md](SIMULATED_PAYMENTS.md). Card processing fees will only exist once a regulated provider is authorized.

### ClamAV: malware scanning (open source, no approved host)

| Item             | Value                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose          | Scan uploaded business documents and attachments before release                                                                                                                                                   |
| Cost             | Software free. It needs about 1 GB of memory after loading and up to 1.9 GB while reloading signatures, and must stay running                                                                                     |
| Where it runs    | Locally and in CI (Docker). Not in a Vercel function (too large, daily signature updates). Not on Render Free (512 MB, sleeps, no disk). Oracle is not approved                                                   |
| Status           | **Production blocker**: production refuses to start without a real scanner and uploads wait (503, try again) when it is down. This is not bypassed. Details: [CLAMAV_HOSTING_REVIEW.md](CLAMAV_HOSTING_REVIEW.md) |
| Founder approval | Yes, for any host                                                                                                                                                                                                 |

### Inactive optional adapters (kept, not used)

| Adapter                  | Setting                     | Status                                                                     |
| ------------------------ | --------------------------- | -------------------------------------------------------------------------- |
| Stripe Connect           | `PSP_PROVIDER=stripe`       | Inactive. No account needed. Using it needs founder approval and a new ADR |
| Resend email             | `NOTIFY_PROVIDER=resend`    | Inactive. `EMAIL_KEY` is required only if this adapter is chosen           |
| Firebase Cloud Messaging | `PUSH_PROVIDER=fcm`         | Inactive                                                                   |
| Supabase storage         | `STORAGE_PROVIDER=supabase` | Inactive. Supabase PostgreSQL is no longer used either                     |

### Fees outside the five platforms (need explicit authorization)

| Item                                | Cost                                     | Notes                                                                                                                                                 |
| ----------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple Developer Program (App Store) | **USD 99 a year** (checked 28 Nov 2026)  | Needed to publish the iOS app. A new account outside the five platforms: not authorized. Source: https://developer.apple.com/programs/whats-included/ |
| Google Play Console                 | **USD 25 once** (checked 28 Nov 2026)    | Needed to publish the Android app. Not authorized. Source: https://support.google.com/googleplay/android-developer/answer/6112435                     |
| Domain name                         | Registrar's annual fee (not priced here) | Not needed for staging: Vercel gives `*.vercel.app` addresses                                                                                         |

## 2. Scale estimates

These are planning estimates, not measurements, to be checked against real usage in staging.

**Assumptions:** 60% of registered customers are active in a month; each makes 6 visits of about 40 API requests; 0.4 orders and 0.3 bookings per active customer a month; about 20 KB of database rows per order and 15 KB per booking; 3 product images per product re-encoded to about 150 KB, 40 products per shop; 2 MB of documents per business; the Vercel CDN serves 90% of repeat public image views.

| Scenario                           | API requests a month | Orders + bookings a month | Database after 12 months | File storage | Fits the approved platforms?                                                                                                           |
| ---------------------------------- | -------------------- | ------------------------- | ------------------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Development                        | Negligible           | Test data                 | Under 50 MB              | Under 100 MB | Yes. Local Docker                                                                                                                      |
| Staging (fictional)                | A few thousand       | Test data                 | Under 50 MB              | Under 100 MB | Yes. Render Free (1 GB) and Blob within the Vercel credit                                                                              |
| 50 businesses, 500 customers       | ~160,000             | 120 + 90                  | ~80 MB                   | ~700 MB      | Vercel and Blob yes, within the credit. **Database no**: Render Free is not for production                                             |
| 100 businesses, 1,000 customers    | ~320,000             | 240 + 180                 | ~150 MB                  | ~1.3 GB      | As above. Blob usage grows with storage and transfer; watch the usage dashboard                                                        |
| 500 businesses, 10,000 customers   | ~2.3 million         | 2,400 + 1,800             | ~1 GB                    | ~7 GB        | Vercel usage may pass the monthly credit; Spend Management would pause the projects. Needs a production database and a capacity review |
| 1,000 businesses, 50,000 customers | ~9 million           | 12,000 + 9,000            | ~5 GB                    | ~14 GB       | Needs a production database, Vercel usage beyond the credit (founder approval) and a load test                                         |

### What this means

- **Staging fits the approved platforms at AED 0**, as long as the Spend Management limit is set with "pause projects".
- **Production does not fit yet.** The blockers are a production database, a scanner host, a regulated payment provider and email for recovery. Each needs a provider outside today's rule or a paid plan, so each needs the founder's explicit authorization.
- **No zero-cost claim is made for production.**

## Superseded

- **AWS** (ADR-0017, ADR-0018), replaced by ADR-0024.
- **Twilio and SMS** (D14 in ADR-0018), replaced by ADR-0024.
- **Supabase (database and storage), Stripe, Resend, Firebase and Oracle** (ADR-0024, ADR-0030 to ADR-0033), replaced by the five-platform rule, ADR-0041.
