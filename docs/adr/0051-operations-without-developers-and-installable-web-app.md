# ADR-0051: Operations without developers, hosted database TLS, and the installable web app

- Status: Accepted (icons provisional; repository stays public for now)
- Date: 2026-12-15
- Context: founder brief of 15 December 2026, sections 6, 7 and 8 (work package D)

## Context

The 15 December status audit listed jobs that still needed a developer at a terminal (creating the
first superadmin, importing legal drafts), no platform analytics beyond the dashboard counters, a
customer web app whose browser Back button left the app, and no offline or update handling for the
installable web app. Section 8 asked for the safest Render database network setting that our
hosting allows, and for the main repository to become private only if CI, Vercel and allowances
are unaffected.

## Decisions

1. **First superadmin from the console.** `/setup` in the admin console creates the first
   superadmin invitation. It exists only while `ADMIN_SETUP_SECRET` (32+ characters) is set on both
   the API and the admin console; otherwise the page and `GET/POST /v1/admin-setup` answer 404.
   The API compares the `x-admin-setup-secret` header in constant time before reading the body.
   Creation runs in one transaction that locks `admin_roles`, so two concurrent requests cannot
   both create a superadmin; once one exists the endpoint answers 409. Each creation is audited
   (`admin.bootstrapped`). The `admin:bootstrap` command uses the same code. Founders remove the
   secret after use.
2. **Legal drafts from the console.** `POST /v1/admin/legal/import-drafts` (permission
   `legal.manage`) imports the bundled drafts as unpublished versions, skipping kinds that already
   have one, and is audited (`legal.drafts_imported`). Publishing stays the existing two-person
   review. Drafts are still drafts: nothing is published automatically.
3. **Platform analytics from existing records.** `GET /v1/admin/analytics` (permission
   `orders.view`) and the admin Analytics page compute buyers, repeat buyers, paid orders, average
   order, delivered share, appointment completion, cancellation and no-show rates, top businesses
   and activity by emirate from orders, appointments and users. No tracking scripts or external
   analytics (ADR-0041). Subscription revenue reporting belongs to the monetization work
   (ADR-0049).
4. **Hosted database connections must use TLS.** On `staging` and `production`, configuration
   validation refuses a `DATABASE_URL` for a non-local host unless `sslmode` is `require`,
   `verify-ca` or `verify-full`. The Render free database must accept `0.0.0.0/0`, because Vercel
   Hobby functions and GitHub-hosted runners have no fixed outgoing addresses; TLS plus a long
   generated password is the protection. Rotate the database password after shared testing.
5. **Customer web: real addresses and Back button.** Screens map to paths
   (`/shop/product?product=<id>` and so on) with `history.pushState`; Back and Forward restore the
   screen, and a reload or a shared link opens the same public screen. Payment, verification,
   password-reset and unsubscribe screens are never written to the address bar or history.
6. **Customer web: offline and updates.** A service worker (written at export time, versioned by
   commit) serves the app shell when offline, caches the hashed bundle and assets, and never
   touches API or other cross-origin requests, so prices, stock and bookings are always live. An
   app-wide strip says when the device is offline, and offers a reload when a new version is
   ready. The worker is only registered in production builds.
7. **Install icons are provisional.** The 192 and 512 pixel icons are a JOIE wordmark on rosewood,
   made from the approved tokens and fonts, until the designed app icon exists (ADR-0047 leaves
   logo and icon to a later design).
8. **Repository stays public for now.** A history scan (gitleaks, every commit) found only
   fictional test values. Making it private would put CI on the GitHub Free private allowance of
   2,000 minutes a month; current use is about 16 minutes per run and roughly 1,400 minutes a month
   and rising, so CI would stop part-way through the month with a budget of AED 0. GitHub Free also
   offers deployment environments (used for the staging approval gate) only on public
   repositories. Revisit when CI use drops or a paid plan is approved.

## Consequences

- No developer is needed to start a new environment's admin team or to load legal drafts.
- A misconfigured hosted `DATABASE_URL` without TLS fails at start-up instead of connecting in
  plain text.
- Browser testing of the installable web app is not physical-device testing; installation and
  offline behaviour still need a check on a real phone.
