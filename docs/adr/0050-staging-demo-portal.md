# ADR-0050: Staging demonstration portal, one-time handoffs and the in-API demo reset

- Status: Accepted (staging only; production refuses it)
- Date: 2026-12-05
- Context: founder brief of 5 December 2026, "Unified Demo Portal and User Access": one central
  private link to test the whole marketplace as customer, product / service / hybrid business and
  administrator, without typing demo passwords, with secure switching, shared staging data, a
  protected reset, and no extra platforms or spending (ADR-0041).

## Decisions

1. **Where it lives.** The portal is a set of pages in the admin console (`/demo-portal`), served
   by the existing `jays-staging-admin` Vercel project under a second free `vercel.app` address,
   `jays-demo-portal.vercel.app`, whose home page redirects to the portal. No new project,
   service or account. The four projects stay separate (business, admin, customer web, API).
2. **Who can get in: two layers.** (a) Vercel Authentication on every deployment of the project
   (unchanged, `all`), so only members of the founder's Vercel account, or people holding a
   share link the founder made, can load any page. (b) A portal sign-in: each operator (the
   founder, then testers the founder adds) enrols an authenticator app (TOTP) through a
   single-use 24-hour link and signs in with their name and a fresh 6-digit code (replay refused,
   rate limited, sessions of 12 hours, revocable). The first operator is created by a one-time
   set-up that is refused once any operator exists. The operator endpoints of the API also need
   a server-to-server secret (`DEMO_PORTAL_SECRET`, a Sensitive variable in the API and admin
   projects only), so the staging access token in the customer web build cannot reach them.
3. **How an account opens: one-time handoff codes.** The portal asks the API for a code bound to
   one persona and one application (32 random bytes, stored hashed, two minutes, single use).
   The browser is sent to that application, which redeems it: business and admin on their
   servers (`/demo/enter?code=…`, then HttpOnly cookies exactly as at sign-in), the customer web
   app in the browser (`/demo-enter#code=…`, a fragment that never reaches a server and is removed
   from the address bar at once). Redemption creates an **ordinary session** of the demo account
   through the existing session stores; the previous session in that browser is ended first.
   Only fictional demo accounts can be opened: fixed demo addresses, `is_demo`, and the demo
   domain are checked at creation and again at redemption. Nothing is impersonated and no
   permission is widened: the account's own roles, memberships and capabilities apply, and user
   and admin tokens keep separate audiences.
4. **Switching.** A small staging-only "Demo" bar in each application links to the portal's
   `/demo-portal/go/<persona>` route, which checks the portal sign-in before making a code. The bar
   grants nothing by itself. Links that arrive from other sites (by `Sec-Fetch-Site` and the
   referrer's origin) get a confirm button instead of switching silently.
5. **Admin MFA.** The admin console's sign-in (password plus TOTP) is unchanged. Opening the admin
   persona from the portal relies on the operator's own TOTP sign-in at the portal. To test the
   real admin sign-in, "Test admin MFA" gives the demo super admin a new random password and a new
   authenticator secret, shown once to that operator (QR code), and audited.
6. **New-user journeys.** New customer: the customer app opens signed out at sign-in/registration;
   staging sends no email, so the sign-up code is issued in Admin → Customers (the existing
   assisted verification, ADR-0041), which also demonstrates the cross-role flow. New business: a
   fresh verified owner on the demo domain with no business, at the start of onboarding; the
   business registration form itself is reachable signed out too.
7. **Demo data and reset inside the API.** The founder's Render database URL is a Sensitive
   variable that nothing outside Vercel can read, and GitHub environments cannot be configured
   from here (ADR-0044). So the staging API loads the data itself: the portal's "Reset demo data"
   drops and recreates the `public` schema, applies every migration, publishes the legal drafts
   (as drafts awaiting legal review) and runs the existing demo loader (ADR-0038) in the same
   function, which now exports `runDemoLoad()`. The API function's maximum duration is raised to
   300 seconds (the Hobby limit); a full load took 44 seconds locally. The reset refuses unless
   the database is marked `staging` (or empty) and every user and admin is on
   `@demo.jays.example`. Portal operators, sessions and the activity log live in the
   `demo_portal` schema (migration 0031, idempotent) and survive resets. Demo passwords from a
   reset are discarded; the command-line loader still writes its 0600 credentials file.
8. **Never in production.** The API configuration refuses `DEMO_PORTAL=on` with
   `APP_ENV=production`; `demoPortalEnabled()` (shared in `@jays/contracts`) is false in
   production whatever the switch says, so every portal route, entry route and switcher bar is a
   404 or renders nothing. The API controller is not registered at all, and it is left out of the
   public OpenAPI document.

## Consequences

- One link for the founder; each tester needs both Vercel access (Hobby has one member, so a
  Vercel share link) and a portal enrolment. Adding Vercel team members would need Vercel Pro,
  which is not authorized.
- Handoff codes appear briefly in the business and admin request URLs (server logs); they are
  single use and expire in two minutes, like OAuth authorization codes.
- A reset blocks the database for about a minute and signs everyone out of the demo accounts.
- The demo loader now ships inside the API function on staging (it imports the test harness and
  `supertest`, moved to runtime dependencies).
