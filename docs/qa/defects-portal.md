# Defects (portal)

### P-BUG-001 Product, storefront and portfolio images broken on all of staging

- Severity: High
- Where: customer app (all pages with images), every device and language; API /v1/media/:id
- Steps: open the customer app as Customer; product cards and hero images are blank. Network: GET /v1/media/<id> -> 401 STAGING_ACCESS_REQUIRED with Cross-Origin-Resource-Policy same-origin (browser shows ERR_BLOCKED_BY_RESPONSE.NotSameOrigin).
- Cause: the staging gate requires the x-staging-access header; <img> tags cannot send it.
- Fix: /v1/media/ added to the gate's open paths (it only serves approved public images via signed short-lived links). PR #63, regression test staging-gate.test.ts.
- Status: Fixed in PR #63. Retested on hosted 16 Dec 15:08 UTC: product and hero images load (screenshots/portal/customer-shop-images-500-en.png). Closed.

### P-BUG-002 Persona entry: the portal sign-in check for testers (QA tooling only)

- Severity: Low (tooling)
- hosted-check.mjs detects a portal session by the operator list, which testers do not see. qa-crawl.mjs uses the "Signed in as" banner. Status: Fixed in PR #63 (qa-crawl); hosted-check unchanged.

### P-BUG-003 Customer app: reload or deep link jumps back to the welcome screen

- Severity: High (section 18 "data persists after refreshing"; back navigation)
- Where: customer app, signed in, every route (/shop, /orders, /appointments, /account ...), all devices
- Steps: open the Customer persona, go to Shop, press reload. The shop shows for a moment, then the welcome screen replaces it.
- Cause: restoring the saved session dispatched the sign-in action, which navigates to the sign-in return address (/welcome).
- Fix: PR #66 (fixes thread, merged 12:43; supersedes the PR #63 change, which was dropped). Status: Fixed in PR #66; hosted retest pending.

### P-BUG-004 Customer app: Arabic switches back to English after a reload (signed in)

- Severity: Medium (section 13)
- Cause: the account's saved language wins at sign-in; the language switch only changed local state.
- Fix: PR #66 (saved with PATCH /me; guests keep it in localStorage). Hosted retest pending.

### P-BUG-005 Customer app: floating "Demo" switcher covers the "View all" link on Shop home (laptop)

- Severity: Low. Where: /shop, 1040 px wide, bottom-right. The pill overlaps section header actions while scrolling. Status: Fixed for business/admin in PR #63 commit 8991e97 (64 px room under every page so the last row is never hidden). The customer pill floats over scrolling content by design (staging-only tool); retest pending. Taken by: portal thread.

### P-BUG-006 Business portal: staff detail overflows horizontally on phones (153 px)

- Severity: Medium (section 12). Where: /business/:id/staff/:staffId, iPhone 13, Arabic and English; widest elements are the shift inputs. Status: Fixed in PR #66 (fixes thread); hosted retest pending.

### P-BUG-007 Admin finance: six money tiles cut amounts at laptop width

- Severity: Medium (design/legibility). Where: /admin/finance, 1040 px, EN; "AED 45,887.3" and "AED 41,399.0" clipped. Evidence: screenshots/portal/admin-finance-desktop-en.png. Status: Fixed in PR #63 (8991e97): three tiles per row from 720 px. Retested on hosted 16 Dec 15:13 UTC (1040 px EN, 500 px AR): fixed. Evidence: admin-finance-retest-desktop-en.png, admin-finance-retest-phone-ar.png. Closed.

### P-BUG-008 Admin finance: stray vertical scroller beside the section tabs

- Severity: Low. Where: /admin/finance tabs, EN and AR, desktop and phone (overflow-x auto implied overflow-y auto). Evidence: admin-finance-desktop-ar.png, admin-finance-phone-ar.png. Status: Fixed in PR #63 (overflow-y hidden). Retested on hosted 16 Dec 15:13 UTC (1040 px EN, 500 px AR): fixed. Evidence: admin-finance-retest-desktop-en.png, admin-finance-retest-phone-ar.png. Closed.

### P-BUG-009 Admin finance (Arabic): "7 يوم" is ungrammatical

- Severity: Low (i18n). Where: finance settings day values. Status: Fixed in PR #63: neutral "الأيام: 7". Retested on hosted 16 Dec 15:13 UTC (1040 px EN, 500 px AR): fixed. Evidence: admin-finance-retest-desktop-en.png, admin-finance-retest-phone-ar.png. Closed.

### Observation O-001 Demo data: all activity is dated on the load day

- Admin dashboard chart shows 29 empty days and every sale on 16 Dec. Section 17 (richer demo data) will spread history over the period. Not a code defect.

### P-BUG-010 Customer shop: the hero fills the whole desktop screen

- Severity: Low (design fidelity). Where: /shop at 1280 px. The hero image takes the full first screen and its text sits below the fold. Evidence: screenshots/portal/customer-shop-hero-desktop-en.png. Owner: design thread (section 2). Status: fixed in PR #67 (f75460c). Retested on hosted 16 Dec 15:42 UTC: hero 360 px tall at 1280x800, text ends at 576 px (above the fold); 390 px unchanged. Closed.

### Observation O-002 Notifications can arrive 1 to 3 minutes late when the site is idle

- The background schedule runs only on the next API request (Vercel Hobby allows one cron a day; ADR-0044). After the reset, 75 notifications waited from 13:40:42 to 13:44:41 UTC and were then sent. Scenario A's order confirmation arrived at 13:44:44. Not a data loss; a known platform limit. A minute run at 13:42:08 took 32 s and sent nothing; cause not found, low priority.

### Observation O-003 Reset margin

- Hosted reset took 267 s against the 300 s function limit (PR #61 loader). Works today; more demo data (section 17) could push it over. Keep any history added small or load it in a second step.

### Observation O-004 Admin commission rule reasons are stored text

- The reason "Default 10% commission (founder decision D2), demonstration data" shows in English on the Arabic page. It is data an administrator typed, not an interface label. Not a defect.

### P-BUG-011 Admin platform revenue page crashes after a plan upgrade

- Severity: High (page unusable). Where: /admin/monetization/revenue, all devices and languages; 500 "Something went wrong".
- Steps: after Scenario F (Services to Complete upgrade with a 298.98 AED proration credit), open Plans and prices > Platform revenue.
- Cause: the credits total is a negative invoice line (-29898 fils) and the page formatted it with the money type, which only accepts non-negative amounts (runtime log: MoneyError "got -29898").
- Fix: the page shows negative totals with a minus sign. Found by the targeted hosted crawl 16 Dec 15:16 UTC. Status: fixed in PR #71 (merged bebeb95). Retested on hosted 16 Dec 15:58 UTC after a reset and a plan upgrade: page loads (desktop EN, phone AR). Closed.

### P-BUG-012 Demo review-queue application could not be approved

- Severity: Medium (demo cannot show scenario C business half). Where: admin /admin/businesses, Bloom Bar Florist Beauty (pending review).
- Actual: Approve answered 422 ONBOARDING_INCOMPLETE (licence document, storefront name and description missing in the seeded application). The rule itself is right; the demo data was incomplete.
- Fix: PR #71: the demo loader gives the application the same fictional scanned licence as the approved demo businesses, plus storefront text. Passed locally, then on hosted after the reset (16 Dec 15:57 UTC): submitted, under review, approved; stale approval 409. Closed.

## P-BUG-013: customer "All categories" and "Brands" indexes unreachable (found by route inventory, 16 Dec)

- Found: route inventory from code (scripts/qa/route-inventory.mjs). /shop/categories, /shop/brands and /services/categories render (hosted page scan OK by direct URL) but no screen navigates to them. The links were on the old home and were dropped in the JOIE rebuild (PR #53). The services home shows only the first 5 categories, so the rest were reachable only through the search filter.
- Fix: text links "All categories" and "Brands" under the shop home tabs, and "All categories" under the services tiles (LinkRow in components/joie.tsx).
- Status: fixed in code; hosted retest pending (needs a tester invite).
