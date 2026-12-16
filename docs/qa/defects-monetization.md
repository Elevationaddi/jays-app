# Defects: monetization (sections 9 and 10)

All found in the local browser and API pass on 16 Dec 2026 and fixed in [PR 65](https://github.com/Elevationaddi/jays-app/pull/65). Hosted retest follows the staging reset.

### M-BUG-001 Personal Shopper plan cannot be bought

- Severity: High
- Where: API `POST /v1/businesses/:id/billing/subscribe`, business page Personal shopper
- Steps/expected/actual: An approved shopper opens Personal shopper, which says a plan is needed. Expected: they can buy the AED 299 plan. Actual: checkout only accepted business plans (422), so no shopper could ever see requests.
- Status: Fixed locally (sold only to approved shoppers while the switch is on; integration test). Hosted retest pending.

### M-BUG-002 Business with more staff or branches than every plan cannot choose a plan

- Severity: High
- Where: Business portal Plan and billing
- Steps/expected/actual: A legacy business with 5 branches opens Plan and billing. Expected: a way to subscribe. Actual: every plan said "does not fit" (409 PLAN_DOES_NOT_FIT) and add-ons could only be bought after a plan.
- Status: Fixed locally (add-ons at checkout, "Choose with add-ons"; integration test). Hosted retest pending.

### M-BUG-003 Shopper cannot quote again after withdrawing

- Severity: Medium
- Where: Business portal Personal shopper
- Steps/expected/actual: Quote a request, withdraw. Expected: quote form again. Actual: the withdrawn quote showed with no form (API allowed a new quote).
- Status: Fixed locally (integration test). Hosted retest pending.

### M-BUG-004 Unstyled buttons on billing, ads, shopper and finance pages

- Severity: Low
- Where: Business Plan and billing, Advertising, Personal shopper, Finance; admin Personal shopper
- Steps/expected/actual: Buttons rendered as plain browser buttons (`className="primary"` and bare buttons are not styled).
- Status: Fixed locally. Hosted retest pending.

### M-BUG-005 Empty interval list on the current plan row

- Severity: Low
- Where: Business Plan and billing
- Steps/expected/actual: On the current plan and interval, the change form showed an empty dropdown and a button that could only fail.
- Status: Fixed locally (form hidden when no interval is available). Hosted retest pending.

### M-BUG-006 Warning on Personal shopper unstyled

- Severity: Low
- Where: Business Personal shopper
- Steps/expected/actual: The "plan needed" notice used a class that does not exist and looked like body text.
- Status: Fixed locally. Hosted retest pending.

### M-BUG-007 Phone tables hide Book and Results columns

- Severity: Medium
- Where: Business Advertising, Plan and billing (320 to 430 px)
- Steps/expected/actual: On phones the action and result columns were off screen behind a sideways scroll.
- Status: Fixed locally (tables become cards below 640 px). Hosted retest pending.

### M-BUG-008 "1 team accounts" wording

- Severity: Low
- Where: Business Plan and billing usage line
- Status: Fixed locally ("In use today: team accounts 1, branches 1."). Hosted retest pending.

### M-BUG-009 Platform revenue page fails after an upgrade credit

- Severity: High
- Where: admin /admin/monetization/revenue, all devices and languages
- Steps/expected/actual: After a plan upgrade (Scenario F) the revenue report has a negative credit line. Expected: the report shows it with a minus sign. Actual: 500, because the page formatted it with the non-negative money type. My local crawl ran before any upgrade, so it missed this.
- Status: Found on hosted by the portal thread (P-BUG-011, 16 Dec 15:16 UTC). Fixed in PR 71 (portal thread). Hosted retest pending.
