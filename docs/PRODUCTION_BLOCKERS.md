# Production blockers

Market readiness audit, 30 November 2026. Part of [MARKET_READINESS_AUDIT.md](MARKET_READINESS_AUDIT.md).

A **production blocker** is anything that stops JAYS from taking real customers, real money or real merchant documents safely. Each one below was checked against the code and a local run, not taken from earlier reports. None can be removed by more development alone: every blocker needs either a founder decision, an exception to the five-platform rule, or a professional sign-off.

The five approved platforms are Claude, ChatGPT, Vercel (paid), GitHub (free) and Render (free). Where a blocker cannot be solved inside that rule, the **minimum exception** is named.

## Summary

| #     | Blocker                                                | Blocks                                                                                                     | Solvable inside the five platforms?                                    | Minimum exception                                                                                       |
| ----- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| PB-01 | No regulated payment provider                          | Every real order, booking, refund, payout and dispute                                                      | **No.** None of the five platforms is a licensed payment processor     | One regulated UAE payment provider with a marketplace (split-settlement) product                        |
| PB-02 | No real merchant payouts                               | Paying businesses                                                                                          | **No** (same reason)                                                   | Included in PB-01: the provider pays merchants. JAYS must not hold funds                                |
| PB-03 | No production database                                 | Any real data                                                                                              | **Only with a paid Render plan** (Render is approved, but free only)   | A paid Render PostgreSQL plan with provider backups                                                     |
| PB-04 | No malware scanner host                                | Trade licences, product images, logos, portfolios, ticket attachments, so **no business can be onboarded** | **Possibly**, with Vercel Sandbox (unproven) or a paid Render instance | Either approve Vercel Sandbox usage on the existing Pro plan (spike first) or a paid Render web service |
| PB-05 | No email delivery                                      | Self-service sign-up verification and password recovery for customers and businesses                       | **No.** None of the five platforms sends email                         | One transactional email sender                                                                          |
| PB-06 | Legal documents are drafts                             | Customer terms, privacy policy, merchant agreement, refund/return/cancellation policies                    | n/a                                                                    | A UAE lawyer's approval                                                                                 |
| PB-07 | Tax rules not approved                                 | VAT on sales, commission and fees; tax invoices and credit notes                                           | n/a                                                                    | A UAE tax adviser's approval and JAYS's TRN status                                                      |
| PB-08 | Data residency not reviewed                            | Storing UAE personal data                                                                                  | Depends on the review                                                  | A data-protection review of the chosen regions                                                          |
| PB-09 | Backups switched off, no RTO/RPO                       | Recovery after failure                                                                                     | **Yes** (GitHub private repository, already built)                     | None: founder creates the repository and keys and approves switching on                                 |
| PB-10 | No production monitoring or alerting                   | Knowing when the service is down or failing                                                                | **Yes** (Vercel logs and observability, a self-built alert cron)       | None                                                                                                    |
| PB-11 | Nothing has ever run on Vercel or Render               | Confidence that the Vercel functions, cron, Blob, Sharp and rate limits behave as tested locally           | **Yes**                                                                | None: founder authorizes private staging                                                                |
| PB-12 | Payment-processing fees are not modelled in the ledger | Accurate merchant earnings and reconciliation once real fees exist                                         | **Yes** (development)                                                  | None                                                                                                    |

The fix found during this audit (service browsing returned an error without a search term) was a blocker for the service marketplace and is **resolved** in this pull request, with a regression test.

## Details

### PB-01 and PB-02: payments and payouts

- **What exists:** a complete simulated payment system (`PSP_PROVIDER=mock`) that stores intents, refunds and payouts in PostgreSQL and sends itself signed webhooks. A customer journey from cart to paid order, return and refund, and booking to cancellation and refund, passed end to end locally on 30 November (`scripts/audit/journeys.mjs`).
- **Why it blocks:** `packages/config/src/env.ts` refuses `PSP_PROVIDER=mock` when `APP_ENV=production`. That is correct: no money moves and no card is collected. Real payments need a licensed processor. In the UAE, collecting payments for third parties and holding their funds is regulated by the Central Bank; JAYS must not build custody or escrow.
- **Minimum exception:** one regulated provider that supports marketplace split settlement, so that the provider pays each merchant directly and JAYS only receives its commission. Detail: [PAYMENT_READINESS.md](PAYMENT_READINESS.md).

### PB-03: production database

- Render Free PostgreSQL expires 30 days after creation, has no backups, no connection pooling and Render says it is not for production. It is acceptable for private staging with fictional data only.
- **Minimum exception:** a paid Render PostgreSQL plan (Render is already an approved platform, but only its free allowance is authorized). Price was **not verified** in this audit; check Render's pricing page before approving. Confirm that the plan includes daily backups or point-in-time recovery, encryption at rest and a region acceptable to the data-protection review (PB-08).

### PB-04: malware scanner

- Uploads are scanned by ClamAV and **fail closed**. Without a scanner, production refuses every upload: trade licences and other onboarding documents, product images, logos and banners, portfolio images and support attachments. Because the onboarding checklist needs documents, **no business can be approved in production** until this is solved.
- Render Free was measured unsuitable (512 MB of memory versus about 1 GB needed, sleeps after 15 minutes, no persistent disk). GitHub Actions is **not** an option: GitHub's terms allow Actions only for building, testing and deploying the repository's own software, not for running a production service.
- **Options inside the approved platforms:**
  1. **Vercel Sandbox** on the existing Vercel Pro plan: short-lived virtual machines with 2 GB of memory per vCPU and snapshots, so a snapshot with ClamAV and its signatures could be started per batch of uploads from the existing cron. Usage counts against the Vercel plan and is capped by Spend Management. **Unproven:** it needs a 2 to 3 day technical spike (start time, signature updates, cost per scan) before it can be relied on, and the founder's approval of the usage.
  2. **A paid Render web service** with at least 2 GB of memory running `clamd` permanently. Simple and well understood, but it is a paid Render plan (exception).
- Do not bypass scanning. Detail: [SECURITY_READINESS.md](SECURITY_READINESS.md).

### PB-05: email

- With `NOTIFY_PROVIDER=none` (staging and production), registration and password reset answer `delivery: "assisted"`. Verified locally on 30 November. The person must contact support, who issues a one-time code in the admin console. The code expires after 10 minutes, and support works 9 AM to 9 PM. A pending account **cannot sign in** until it is verified.
- This means no customer or business can join or recover an account without a support conversation. That is workable for a small invited pilot, not for a public launch.
- **Minimum exception:** one transactional email sender. The inactive Resend adapter already exists (1 to 2 days to activate). An existing company mailbox over SMTP would avoid a new account but is still outside the five platforms, needs a new SMTP adapter (2 to 3 days) and is limited by the mailbox provider's sending caps.

### PB-06 to PB-08: professional sign-offs

See [FOUNDER_ACTIONS.md](FOUNDER_ACTIONS.md) and [OPERATIONAL_READINESS.md](OPERATIONAL_READINESS.md). `LEGAL_REVIEW_COMPLETE=false` and `TAX_RULES_APPROVED=false` stay off until a named professional signs.

Data residency: the API is configured for the Mumbai Vercel region (`apps/api/vercel.json`, `bom1`); a Vercel Blob store defaults to Washington, D.C. (`iad1`) unless another region is chosen; Render PostgreSQL offers US, EU and Singapore regions and no UAE region was found. Whether storing UAE customers' personal data there is permitted (UAE Federal Decree-Law 45 of 2021 on personal data protection, and any sector or free-zone rules) needs a lawyer.

### PB-09: backups

The encrypted backup system is built and its restore drill passed locally on 30 November (age encryption, checksum, ledger balance check, append-only triggers present) and in CI. It is switched off (`BACKUPS_ENABLED`, `FILE_BACKUPS_ENABLED`), there is no production database to back up yet, and **no recovery time or recovery point objective has been set**. Proposal in [INFRASTRUCTURE_READINESS.md](INFRASTRUCTURE_READINESS.md).

### PB-10: monitoring

Prometheus alert rules and a runbook exist (`infra/observability`), but nothing runs Prometheus on the approved platforms, and there is no error-reporting service. In production, only Vercel's own logs and observability would be available. A small development task (an alert cron that checks health, error rates and the outbox, and opens an in-app admin alert and a GitHub issue) closes this inside the five platforms.

### PB-11: never deployed

A Vercel MCP check on 30 November found no JAYS project on the founder's Vercel account. The configuration, Vercel bundle check and container builds pass in CI, but nothing has run on Vercel or Render. The first private staging deployment must confirm raw webhook bodies, cron authentication, Blob signed URLs, Sharp in the function bundle and PostgreSQL rate limiting.

### PB-12: processing fees

The ledger accounts are `psp_clearing`, `merchant_payable`, `payouts_in_transit`, `platform_commission`, `platform_output_vat` and `unallocated_receipts` (`packages/db/migrations/0010_commission_tax.sql`). There is no account for the provider's processing fee, so with a real provider, merchant earnings and reconciliation would not match settlement reports. Who bears the fee (JAYS or the merchant) is a commercial decision for the founder.
