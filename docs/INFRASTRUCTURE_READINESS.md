# Infrastructure readiness

Market readiness audit, 30 November 2026. Part of [MARKET_READINESS_AUDIT.md](MARKET_READINESS_AUDIT.md). Prices that this audit did not verify are marked **unverified**. Nothing was deployed or bought. Costs already documented in [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md) are not repeated.

## 1. What is configured today

| Need                 | Configuration in the repository                                                                                        | Verified how                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Frontend hosting     | Vercel projects for the business portal, admin console and customer web build (Next.js and Expo web)                   | Builds pass locally and in CI. **No JAYS Vercel project exists** (Vercel check, 30 Nov) |
| Backend hosting      | One Vercel Node function for the NestJS API (`apps/api/vercel.json`: 1024 MB, 60 s, region `bom1`)                     | Vercel bundle check in CI (files traced as Vercel does). Never run on Vercel            |
| PostgreSQL           | Local Docker for development; Render Free for private staging (`?sslmode=require`)                                     | Local and CI PostgreSQL. Render never used                                              |
| Database persistence | Render Free **expires after 30 days** (14-day grace, then deleted), no backups                                         | Render documentation (ADR-0041)                                                         |
| File and image store | Private Vercel Blob store; uploads and downloads go through signed API URLs; 4 MB limit (function body 4.5 MB)         | Adapter unit tests. Never run against Vercel                                            |
| Merchant documents   | Same private store under `private/`, five-minute audited links                                                         | Integration tests with local storage                                                    |
| Background jobs      | Vercel Cron: every minute, every 5 minutes, hourly (`/v1/internal/cron/*`, secret required). Locally: a worker process | Cron integration tests; local worker ran on 30 Nov                                      |
| Connection pooling   | `DB_POOL_MAX=3` per function instance; no pooler on Render Free                                                        | Configuration only                                                                      |
| Rate limits          | PostgreSQL counters on Vercel (no Redis); Redis locally                                                                | Integration tests                                                                       |
| Monitoring           | Prometheus rules and runbook exist, but no Prometheus server on the approved platforms; Vercel logs only               | Not operational                                                                         |
| Error reporting      | None beyond structured logs with request ids                                                                           | Not operational                                                                         |
| Spending limits      | Founder must set Vercel Spend Management ("pause projects") before staging                                             | Not done yet                                                                            |

## 2. Assessment by item

| Item                   | Development | Private staging                                             | Commercial production                                                                                                           |
| ---------------------- | ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Frontend hosting       | Local       | Vercel (existing Pro) — suitable                            | Vercel Pro — suitable                                                                                                           |
| Backend hosting        | Local       | Vercel function — suitable                                  | Vercel function — suitable for the pilot; watch cold starts and function-to-database latency                                    |
| PostgreSQL             | Docker      | Render Free — suitable with fictional data, rebuilt monthly | **Not available.** Render Free is unsuitable. Needs a paid Render plan (exception)                                              |
| Database expiration    | n/a         | 30 days; documented monthly rebuild                         | Must not expire: paid plan                                                                                                      |
| File and image storage | Local disk  | Private Blob — suitable                                     | Private Blob for documents — suitable; public images should move to a cached delivery path (section 5)                          |
| Private documents      | Local disk  | Uploads disabled on staging by design                       | **Blocked** until a malware scanner host exists                                                                                 |
| Background jobs        | Worker      | Vercel Cron — suitable                                      | Vercel Cron — suitable; needs alerting when a run fails                                                                         |
| Scheduled tasks        | Timers      | Vercel Cron                                                 | Vercel Cron                                                                                                                     |
| Connection pooling     | n/a         | Small pool per instance — acceptable                        | Needs a database plan with enough connections or a pooler; many function instances × 3 connections can exhaust a small database |
| API execution limits   | n/a         | 60 s, 4.5 MB body — acceptable                              | Acceptable; large exports must stream or paginate                                                                               |
| Server memory          | n/a         | 1024 MB function                                            | Acceptable for the API. ClamAV needs its own host (about 1 GB+ resident)                                                        |
| Bandwidth              | n/a         | Within the Vercel credit                                    | Every product image passes through two function calls (redirect plus signed stream); costly at scale                            |
| Regional hosting       | n/a         | Pick the Vercel region nearest the Render database          | Function, database and Blob store should be in one region                                                                       |
| Data residency         | n/a         | Fictional data only — no issue                              | **Open:** no UAE region confirmed on Vercel Blob or Render; legal review needed                                                 |
| Cold starts            | n/a         | Expected and acceptable                                     | Acceptable for the pilot; measure on staging                                                                                    |
| Monitoring             | Logs        | Vercel logs                                                 | **Gap:** add an alert cron and uptime check (no new platform needed)                                                            |
| Error reporting        | Logs        | Vercel logs                                                 | **Gap:** add a small error-capture endpoint and admin view, or use Vercel Observability                                         |
| Reliability and uptime | n/a         | Best effort                                                 | Vercel is highly available; the database plan decides real uptime. No SLA has been chosen                                       |
| Scaling                | n/a         | n/a                                                         | Functions scale automatically; the database is the limit (section 4 of the audit)                                               |
| Spending limits        | n/a         | Spend Management required                                   | Spend Management required; a paid database is a fixed monthly cost                                                              |

## 3. Recommended architecture

### Local development (ready today)

Docker PostgreSQL and Redis, the API, worker, business portal and admin console run locally, with mock adapters. ClamAV runs in Docker with `docker compose --profile scanner`. Verified on 30 November: all checks, 370 unit and 261 integration tests, 6 browser checks and 13 HTTP journeys pass.

### Private staging (ready to deploy after authorization)

Vercel (four projects), Render Free PostgreSQL, a private Vercel Blob store, GitHub `staging` environment for migrations and demo data, fictional data only, simulated payments, in-app notifications, document uploads switched off. Cost: inside the existing Vercel Pro credit, with Spend Management set to pause projects. Rebuilt every 30 days. Setup: [FOUNDER_SETUP_GUIDE.md](FOUNDER_SETUP_GUIDE.md).

### Commercial production (not possible without exceptions)

| Layer        | Recommendation                                                                                              | Within the five platforms?                  |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Web and API  | Vercel Pro (existing)                                                                                       | Yes                                         |
| Database     | Paid Render PostgreSQL with backups or point-in-time recovery, same region as the function                  | Render yes; **paid plan = exception**       |
| Files        | Private Vercel Blob for documents; images served with long cache headers from a cacheable path              | Yes                                         |
| Malware scan | Vercel Sandbox (after a successful spike) or a paid Render instance with 2 GB+                              | Vercel yes (usage); Render paid = exception |
| Jobs         | Vercel Cron                                                                                                 | Yes                                         |
| Backups      | Encrypted daily dumps to a private GitHub repository, plus the provider's own backups, plus an offline copy | Yes                                         |
| Monitoring   | Vercel logs and observability, an alert cron, GitHub issue alerts                                           | Yes                                         |
| Payments     | Regulated provider                                                                                          | **No: exception**                           |
| Email        | Transactional email sender                                                                                  | **No: exception**                           |

**Free infrastructure is suitable only for development and private staging.** Render Free cannot hold production data (it expires and has no backups). Production is not ready until a non-expiring database with backups, a scanner host and a payment provider exist.

## 4. Backups and disaster recovery

| Check                     | State on 30 November 2026                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Automated database backup | Built: daily GitHub Actions job in a separate private repository (`infra/backup/backup-repo`). **Switched off**                                                      |
| Encryption                | age public-key encryption; GitHub only holds the public key, so it cannot decrypt                                                                                    |
| Key management            | Private keys kept offline by the founder, separate keys for database, images and documents. **Keys not yet created**                                                 |
| Retention                 | 30 days (releases older than 30 days deleted)                                                                                                                        |
| Integrity verification    | SHA-256 checksum, download-back check after upload, restore drill script                                                                                             |
| Restoration procedure     | `infra/backup/restore.sh`, `restore-check.sh`; drill passed locally (30 Nov, 1.7 s on the seed database) and in CI on demo data                                      |
| Failure alerts            | Failed run opens a GitHub issue; a staleness check alerts if no backup is newer than the limit                                                                       |
| Offline copy              | Procedure documented; not performed                                                                                                                                  |
| Uploaded media backups    | Weekly encrypted export from Vercel Blob (separate key). Switched off                                                                                                |
| Merchant documents        | Weekly encrypted export with its own key. Switched off                                                                                                               |
| Financial record recovery | Ledger is in the database dump; the drill checks the ledger still balances and the append-only triggers exist                                                        |
| Disaster recovery plan    | Runbook for restore exists; no full-environment recovery rehearsal (Vercel projects, secrets, Blob, DNS)                                                             |
| RTO / RPO                 | **Not established.** Proposed: RPO 24 hours with daily dumps (minutes if the paid database has point-in-time recovery); RTO 4 hours, to be proven by a staging drill |

**Could the whole marketplace be restored today?** Not in production, because there is no production database, backups are off and keys do not exist. In principle yes: the database restore is proven, files can be re-imported, and the Vercel projects can be recreated from GitHub, but the full rehearsal has not been done.

Before production backups can be activated: a production database, the private backup repository and keys (founder), the repository variables switched on, one successful scheduled run, one restore from a downloaded backup into a scratch database, an offline copy, and an agreed RTO/RPO.

## 5. Changes recommended inside the approved platforms (no new cost)

1. **Image delivery:** product and venue images are public content but are served through two API function calls per view (`GET /v1/media/:id` redirects to a signed `/v1/storage/objects/...` URL streamed by the function, with `max-age=60`). At scale this is the largest bandwidth and invocation cost. Serve approved public images from a separate public Blob store or with long-lived cache headers on a stable URL; keep documents private. Effort: 2-3 days.
2. **One region:** put the API function, Render database and Blob store in the same region once residency is decided. The current `bom1` setting is only correct if the database is near Mumbai.
3. **Alert cron:** a scheduled check of health, 5xx rates, outbox lag, failed cron steps, backup age and payout/reconciliation failures, raising admin in-app alerts and GitHub issues. Effort: 2-3 days.
4. **Connection budget:** cap function concurrency or the pool so `instances × DB_POOL_MAX` stays below the database's connection limit.
