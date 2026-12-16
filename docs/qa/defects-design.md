# Defects (design)

Found 16 Dec 2026 comparing all 93 designed screens (customer C-01..C-30, business B-01..B-31, admin A-01..A-35) with the approved prototype renders. Screens were captured locally from main at 29f9a85, the same code staging runs. Fixes are in PR #64. "Retested on hosted" is filled in after PR #64 deploys.

### D-BUG-001 Admin KPI tiles and stat cards cut amounts off

- Severity: Medium
- Where: admin /admin/dashboard (period tiles), /admin/finance (balances), /admin/pilot (offer card); desktop 1280-1440, EN and AR
- Steps / expected / actual: open the page. Expected: whole amounts. Actual: "AED 15,5…", "AED 45,2…", "0% commission for 30 days, th…".
- Status: Fixed in PR #64 (values wrap, tiles reflow with a 150 px minimum). Hosted 16 Dec 13:10 UTC (QA lead): dashboard and pilot pass; /admin/finance at 1040 px still clipped the six money tiles, with a stray tab scroller. Fixed again in PR #63 (8991e97: three tiles per row from 720 px). Retest after deploy.

### D-BUG-002 Finance settings in days shown as AED amounts

- Severity: Medium (misleading financial display; stored values were correct)
- Where: admin /admin/finance, Finance settings table
- Steps / expected / actual: expected "7 days", "30 days". Actual "AED 0.07", "AED 0.30" for subscription grace, invoice lead, founding offer and annual refund window.
- Status: Fixed in PR #64 (every *_days key shows days, every *_bps key a rate)

### D-BUG-003 B-05 New business did not follow the prototype

- Severity: Medium (design fidelity)
- Where: business /business/new, all devices
- Expected: paired name fields, Products / Services / Both cards, Cancel + "Continue to documents". Actual: checkboxes "Manage Products / Manage Services", one "Create business" button, then back to the gateway.
- Status: Fixed in PR #64. Emirate and category stay in the onboarding checklist because the create API does not take them (documented deviation). Hosted 16 Dec 13:10 UTC: choice cards and validation pass (submit not exercised on hosted).

### D-BUG-004 Business register showed the customer terms label

- Severity: Low
- Where: business /register. Actual: "I accept the customer terms and privacy policy". Merchant terms are accepted at onboarding.
- Status: Fixed in PR #64 (business wording; also Show/Hide password and prototype link placement on B-01/B-02). Hosted 16 Dec 12:39 UTC: staging deploy b4bf19d serves the new sign-in and register markup (HTML fetch, not a rendered screenshot).

### D-BUG-005 Inventory "Export CSV" missing (B-13)

- Severity: Low
- Status: Fixed in PR #64 (route handler; cells prefixed so spreadsheet formulas never run) Hosted 16 Dec 13:10 UTC: Export CSV link present (download not exercised on hosted).

### D-BUG-006 Business order rows said only "1 item" (B-15)

- Severity: Low
- Expected: item names and customer. Status: Fixed in PR #64 (API adds titles and customerName to the merchant order list; regression assertion in checkout.int.test) Retested on hosted 16 Dec 13:10 UTC: pass.

### D-BUG-007 Admin activity feed showed raw audit codes (A-04)

- Severity: Low. Actual: "ticket.create / support_ticket". Status: Fixed in PR #64 (words plus who acted; Arabic keeps the code because the audit actions have no translations) Retested on hosted 16 Dec 13:10 UTC: pass.

### D-BUG-008 Admin tax document page had no header (A-23)

- Severity: Low. Status: Fixed in PR #64 (back link, document number, Print / save as PDF)

### D-BUG-009 Unstyled buttons on the new monetization screens

- Severity: Low. Where: business billing, ads, shopper, finance payout form; admin personal shopper. Status: Fixed in PR #64 (JOIE button styles)

### D-BUG-010 Branch subtitle showed "Asia/Dubai" (B-23)

- Severity: Low. Status: Fixed in PR #64 (shows the address and emirate)

### D-BUG-011 US spelling "Canceled" in labels

- Severity: Low. Status: Fixed in PR #64 for UI labels and the business cancellation notice. Open: the customer notification templates in the database (migration 0007) still say "canceled"; changing them needs a new template version migration, left to the fixes thread.

### D-BUG-012 Paired fields stretched by a hint (B-11, B-23)

- Severity: Low. Status: Fixed in PR #64

## Known gaps kept (not defects, or need data or a decision)

- C-04 / C-11 rating line shows only when the store has reviews (data dependent). C-18 order lines have no thumbnail; C-24 customer invoice has no PDF button (the customer app has no download route yet).
- B-06 onboarding, B-09 storefront, B-14 delivery and B-28 finance use a different card arrangement from the prototype but carry the same content and actions; B-16 / B-20 show no "Your earnings" line on orders (the merchant order API has no commission field).
- B-22 service page has no "Who performs it" switches; staff are assigned from the staff page (B-27).
- Prototype-only items with no data or not allowed: admin global search, maps, store cover photos (founder supplies photography), sidebar counters.
- A-01 admin sign-in keeps the light background (prototype is dark); low priority.

### D-BUG-013 Light grey small text below WCAG AA (from F-BUG-012)

- Severity: Medium. Where: customer notification dates, account footer, day-off names, struck prices; portal calendar labels and off shifts. Actual: #9A8B86 at 3.1:1.
- Status: Founder chose "Use darker approved grey" (16 Dec 15:16 UTC). Fixed in PR #67 (merged f75460c): approved secondary text (6.2:1), hero scrim 50%, regression test in apps/business/src/lib/tokens.test.ts. Hosted retest pending deploy.

### D-BUG-014 Shop hero fills the desktop screen (from P-BUG-010)

- Severity: Low. Where: customer shop at 1280 px; also welcome and product images on desktop.
- Status: Fixed in PR #67 (merged f75460c): aspect image slots capped at 360 px, product gallery at 560 px; phone unchanged. Local evidence: screenshots/design/P-BUG-010-desktop-1280-local.png and P-BUG-010-phone-390-local.png. Hosted retest pending deploy.
