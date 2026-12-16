# QA scans (responsive, Arabic, accessibility, console, PWA)

Regression tools from the 16 Dec 2026 QA brief (sections 12, 13, 15, 16, 22). Results and defects
for these sections live in `docs/qa/matrix-fixes.csv` and `docs/qa/defects-fixes.md`.

| Script              | What it checks                                                                                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customer-scan.mjs` | Customer web app: every route at 320-1920 px in English, then Arabic (switched through Account > Language), sideways scroll, tap targets under 24 px, Arabic text, console and network errors, axe at 390 and 1440 px.    |
| `portal-scan.mjs`   | Business portal and admin console: crawls each persona's pages (MAX_PAGES), EN and AR, same checks.                                                                                                                       |
| `pwa-check.mjs`     | 12 checks PWA-01..12 on an emulated phone: manifest, service worker, installability, session, direct links, back button, shop and booking journeys, offline start and recovery, update banner (UPDATE_SW), script errors. |

All need Playwright and axe-core (`NODE_PATH` pointing at them, `AXE` at `axe.min.js`).

## Local

Start the API, the portals (3001, 3002) and the customer export (8081) with the demo load, then
run a script with an output folder, e.g. `node scripts/qa/customer-scan.mjs /tmp/qa-customer`.
Sign-ins use `apps/api/demo-credentials.json`. Mind the API limits: 5 sign-ins per account per
15 minutes (the scans reuse one session; `CUSTOMER_EMAIL` picks another customer).

## Hosted staging

Set `PORTAL_URL` and the scans enter each persona through the demo portal (ADR-0050), exactly as a
tester does; see `hosted-auth.mjs` for every variable. Run them from a Vercel Sandbox (staging is
behind Vercel sign-in), with temporary Protection Bypass for Automation secrets that you revoke
afterwards, and a tester invite from a portal operator. Keep `OPERATOR_SECRET_FILE` and
`PORTAL_STATE_FILE` inside the sandbox. The portal allows 5 sign-ins per name per 15 minutes, so
sign in once and let every script reuse `PORTAL_STATE_FILE`. `REMOVE_TESTER=1` (or "Remove my
access") removes the tester at the end. Never run Tools > Reset demo data for a scan.

These checks run in emulated browsers. They do not replace testing on a physical phone
(`docs/qa/PHONE_TESTING.md`) or a production security review.
