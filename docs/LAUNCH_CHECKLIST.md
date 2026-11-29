# Launch checklist

What must be true before the **staging** deployment, the **pilot**, and **production**. An item is ticked only with evidence: a merged PR, a test run, or a sign-off by a named person. Nothing here is ticked by assumption.

Last updated: 29 November 2026 (five approved platforms, [ADR-0041](adr/0041-five-approved-platforms.md)). Related: [founder decisions](FOUNDER_DECISIONS.md), [costs](INFRASTRUCTURE_COSTS.md), [setup guide](FOUNDER_SETUP_GUIDE.md), [staging runbook](STAGING.md).

## Staging (needs founder authorization to deploy)

Staging uses only Vercel, GitHub and Render Free, with fictional data and simulated payments.

- [x] Five-platform configuration merged: Vercel Blob private storage, in-app notifications only, simulated payments persisted in PostgreSQL, Render PostgreSQL connection settings (ADR-0041; nothing deployed)
- [x] Marketplace functions complete: promotion codes, campaigns, saved venues, distance lists, category and brand pages, business clients, promotions and settings, admin customers (ADR-0042)
- [x] Demo accounts for a customer, a product business, a service business, a hybrid business and every admin role (DEMO_DATA.md)
- [ ] Founder sets a Vercel **Spend Management** limit with "pause projects" (setup guide, step 2)
- [ ] Founder creates the four Vercel staging projects from GitHub (setup guide, step 3)
- [ ] Founder creates the Render Free PostgreSQL database for staging and notes its expiry date (setup guide, step 4)
- [ ] Founder creates the private Vercel Blob store and connects it to the staging API project only (setup guide, step 5)
- [ ] Environment variables added in Vercel and GitHub secrets added to the `staging` environment (setup guide, steps 6 and 7)
- [ ] Migrations applied and demo data loaded by the GitHub workflows (setup guide, step 8)
- [ ] Staging checks in setup guide step 10 pass, recorded with screenshots: sign-in, a simulated successful payment, a simulated decline, a refund, a booking with a promotion code, an assisted verification code
- [ ] Founder gives the final staging authorization

## Pilot (Abu Dhabi, 30 days; needs founder approval to launch)

The pilot needs **real** payments and a **production** database. Neither is authorized under the five-platform rule, so the pilot cannot start until the production blockers below are resolved.

- [x] Phases 0 to 16 merged with passing CI
- [x] Pilot promotion mechanism built: 0% at capture for each business's first 30 days, notices, dashboard, audit (ADR-0034)
- [ ] Founder approves the visual design and branding, and it is built and audited (docs/design-handoff)
- [ ] Founder approves the list of 30 product and 20 service businesses
- [ ] Pilot promotion recorded for each founder-approved business
- [ ] Founder reviews the [pilot plan](PILOT_PLAN.md) and gives the launch go-ahead
- [ ] Merchants verified and onboarded; training guide sent
- [ ] Legal documents approved by a lawyer (they are drafts today)
- [ ] Support rota for 9 AM to 9 PM staffed (support also issues assisted sign-up and password codes)
- [ ] Daily encrypted backup running, and one restore drill passed

## Production (blocked until each item has a sign-off)

- [ ] **Production database:** Render Free PostgreSQL expires after 30 days, has no backups and is "not for production". No other database provider is authorized. **Blocker**
- [ ] **Malware scanning:** a real ClamAV scanner is running. No approved platform can host it for free (Render Free sleeps and has no persistent disk; Vercel functions are too small). Uploads fail closed. **Blocker** (CLAMAV_HOSTING_REVIEW.md)
- [ ] **Payments:** a regulated payment provider is explicitly authorized; production refuses the simulated system. No custody or escrow exists. **Blocker**
- [ ] **Email for account recovery:** no email provider is authorized, so sign-up and password codes go through support. Self-service recovery needs an approved provider. **Blocker**
- [ ] **Push notifications:** in-app only. Phone push needs an approved provider (optional for launch)
- [ ] **Legal:** a lawyer approves every document and the per-emirate checklist. No lawyer is appointed yet
- [ ] **Tax:** a UAE tax adviser approves the VAT rules (including the VAT base for seller-funded discounts); JAYS's TRN status is confirmed
- [ ] **Data protection:** where production data is stored is reviewed under UAE law
- [x] **Backups:** destination approved (separate private GitHub repository plus an offline copy, 29 Nov 2026)
- [ ] **Backups:** the founder approves the final configuration and switches them on (`BACKUPS_ENABLED=true`, then `FILE_BACKUPS_ENABLED=true`)
- [ ] **App Store and Google Play:** these are accounts outside the five approved platforms and need explicit authorization, then review
- [ ] **Real devices:** iOS and Android testing actually performed and recorded
- [ ] **Security review:** no open high-severity code finding (docs/SECURITY_REVIEW.md), but the scanner, the production database and data residency are open, and no external penetration test has been done
