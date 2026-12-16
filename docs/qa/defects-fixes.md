# Defects: fixes thread (sections 12, 13, 15, 16, 22)

Found by scripts/qa/customer-scan.mjs, portal-scan.mjs and pwa-check.mjs, first locally on main 29f9a85 with the full demo load (same code as staging), then on hosted staging on 16 Dec (customer 12:52-12:58 UTC on 7f81b5e, portals 13:14-13:28, PWA 13:18-13:22). Hosted runs use scripts/qa/hosted-auth.mjs (demo portal tester, temporary bypass secrets, both removed afterwards).

### F-BUG-001 Signed-in screens opened from a link fall back to the welcome screen

- Severity: High
- Where: customer web, /orders/detail, /support/detail, /appointments/detail (and /orders, /cart), signed-in customer, all widths, EN and AR
- Steps / expected / actual: open a saved or shared address of an order, ticket or appointment (or reload it). Expected: that screen. Actual: the screen called the API before the saved session was restored (401) and the restored sign-in sent the person to the welcome screen.
- Status: Fixed in PR #66. Retested on hosted (16 Dec): PWA-05 pass; /orders/detail and /support/detail opened by address in EN and AR. Regression: state.test.ts, pwa-check PWA-05.

### F-BUG-002 Language choice is lost and never saved to the account

- Severity: Medium
- Where: customer web, all signed-in screens, Arabic
- Steps / expected / actual: choose Arabic, reload or sign in again. Expected: Arabic stays. Actual: the profile language (English) came back; notifications also used the old profile language.
- Status: Fixed in PR #66. Retested on hosted (16 Dec): 23 routes stayed Arabic after switching through Account > Language. Regression: locale-store.test.ts, customer-scan Arabic pass.

### F-BUG-003 Browser back after opening a direct link goes to the home page

- Severity: Medium
- Where: customer web, any screen opened by address
- Status: Fixed in PR #66. Retested on hosted (16 Dec): PWA-06 pass. Regression: pwa-check PWA-06.

### F-BUG-004 Checkbox, switch, tab and expanded states missing for screen readers

- Severity: High (axe critical aria-required-attr)
- Where: customer web /services/search, /account/security, /privacy, booking add-ons, tabs, product details
- Steps / expected / actual: React Native Web ignores accessibilityState, so role=checkbox/switch had no aria-checked, tabs no aria-selected.
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no aria-required-attr on 46 customer pages. Regression: customer-scan axe.

### F-BUG-005 Invalid list structure on the services home

- Severity: Medium (axe critical aria-required-children)
- Where: customer web /services (category tiles), order timeline
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no finding.

### F-BUG-006 Screens have no main landmark or level-1 heading

- Severity: Low (axe moderate, every screen)
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no finding on the customer app.

### F-BUG-007 Small tap targets on phones (customer)

- Severity: Medium (WCAG 2.2 2.5.8, under 24 px)
- Where: welcome "Change"/"Sign in", tab "All", "View all", search back button, product store link, password "Show", "Mark all read", privacy "Request"
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no customer target under 24 px at 320-430.

### F-BUG-008 Portal pages scroll sideways on phones

- Severity: Medium
- Where: business dashboard, storefront, team, orders, services home, staff hours, photo upload, promotions (768-1024 too), admin dashboard, tax document, security (820)
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no page-level sideways scroll on 200 portal pages (the only flagged items were the closed demo switcher menu, a scan false positive, see F-P-05).

### F-BUG-009 Small links and buttons in the portals

- Severity: Low
- Where: back links, panel header links, dashboard attention links, gateway "Add another business", admin wordmark, table buttons/inputs
- Status: Fixed in PR #66. Retested on hosted (16 Dec): only F-BUG-018 remains.

### F-BUG-010 Wide tables cannot be scrolled with the keyboard

- Severity: Medium (axe serious scrollable-region-focusable, 15 pages)
- Status: Fixed in PR #66. Retested on hosted (16 Dec): no scrollable-region-focusable finding. Regression: packages/ui scroll-regions.test.ts.

### F-BUG-011 Portal landmarks and table headers

- Severity: Low (axe moderate/minor: region, landmark-unique, empty-table-header, page-has-heading-one on admin tax document)
- Status: Fixed in PR #66. Hosted retest found two follow-ups: F-BUG-016 and F-BUG-017 (the second caused by this fix).

### F-BUG-012 Tertiary text colour fails contrast

- Severity: Medium (axe serious color-contrast)
- Where: customer /notifications dates, /account footer note, /shop hero kicker over photos; business staff hours day names (off days)
- Steps / expected / actual: token text.tertiary #9A8B86 is 3.1:1 on the page colour #FBF9F4 (4.5:1 needed for small text). The hero kicker #FFF8CA sits on a 32% scrim over photos.
- Status: Taken by the design thread: PR #67 (raise small text contrast). Still present on hosted 16 Dec (/shop, /notifications, EN and AR).

### F-BUG-013 Small remaining sideways scroll

- Severity: Low
- Where: business finance at 390-430 px (3-10 px), admin dashboard at 320 px (7 px, outside the main area), admin support ticket at 820 px
- Status: Not reproduced on hosted 16 Dec (no page-level sideways scroll on 200 portal pages). Closed.

### F-BUG-014 Card names skip visible text (label in name)

- Severity: Medium (axe serious label-content-name-mismatch, WCAG 2.5.3)
- Where: customer web /shop hero, product cards (/shop, /shop/search), venue rows (/services, /services/venues), service rows (/services/search); EN and AR; hosted only (local data had no campaign)
- Steps / expected / actual: the explicit accessible names left out visible text (brand, hero line, area, rating, duration, "Book"), so voice-control users cannot say what they see.
- Status: Fixed in PR #68. Retested on hosted (16 Dec 13:18 UTC): venue and service rows 0 findings. Hero and product cards still flagged on hosted although their names now equal the visible text in order; locally only cards with a struck-through was-price are flagged (the name says "was AED 65" where the screen shows only "AED 65"). Open for the hosted remainder; recheck once images load (PR #63), as the hosted pages differ only in the broken images.

### F-BUG-015 Language button name differs from its visible word (portals)

- Severity: Medium (axe serious label-content-name-mismatch, WCAG 2.5.3; every business and admin page, hosted)
- Steps / expected / actual: the button shows "العربية"/"English" but was named "Language".
- Status: Fixed in PR #69 (merged, deployed 16 Dec 13:40 UTC). Hosted check: the live admin sign-in page now renders the hidden "Language:" prefix and the visible word inside the button. Signed-in pages need a new tester invite for a full axe rerun. Regression: packages/ui/styles/portal-a11y-markup.test.ts.

### F-BUG-016 Staging notice outside landmarks (portals)

- Severity: Low (axe moderate region, 59 pages, staging only)
- Status: Fixed in PR #69. Hosted check: live pages render <aside class="staging-notice" aria-label="Staging notice">.

### F-BUG-017 Two banners on admin pages

- Severity: Low (axe moderate landmark-no-duplicate-banner and landmark-unique, 25 admin pages)
- Cause: PR #66 made the shell top bar a header; the admin toolbar was already a header outside main.
- Status: Fixed in PR #69 (toolbar is a plain block). Same regression test.

### F-BUG-018 Small form controls in promotions and admin monetization

- Severity: Low (WCAG 2.2 2.5.8)
- Where: business /promotions (two inputs), admin /monetization (one input 23 px high), phones
- Status: Open (found in the last hosted run; not yet inspected).

### Not a defect: images on staging

- The customer app's images failed on staging (ERR_BLOCKED_BY_RESPONSE on /v1/media). Fixed by the QA lead thread in PR #63; retested on hosted 16 Dec 15:15 UTC (images load at 500 and 1280 px).
