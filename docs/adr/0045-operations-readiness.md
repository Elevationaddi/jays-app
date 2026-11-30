# ADR-0045: Operations readiness: settings, maintenance mode, feature switches, commission notices, incidents and risk flags

Status: Accepted. Commercial values stay as the founder approved them for private testing on 30 November 2026.

Date: 2026-11-30

## Context

The founder's brief "Final Market Readiness and Functionality Completion" (30 November 2026) asked for every remaining feature that can be built without a new platform, account or expense. Checked against the repository, these were missing:

- commission changes were announced only for business-specific rules, without a history page;
- there was no central settings area, no maintenance mode and no way to pause a feature in an emergency;
- low stock, risk signals and platform health produced no alert;
- there was no security incident register and no record of app errors;
- platform-funded discounts were undecided, with nothing stopping them being switched on by accident.

## Decision

1. **Commission notices for every rule scope.** Creating a fee rule (platform, category, business, or business plus category) creates one `commission_notices` row per business whose rate actually changes, in the same transaction. The rate in force just before the rule takes effect is compared with the rate after it, using the same precedence as checkout (`feeRuleFor`). Each notice records the previous rate, the new rate, the effective date, the scope, the category and the reason. It is append-only and unique per rule and business. An in-app notice (`commission.notice`, English and Arabic) goes to members with `finance.view`. Businesses see the history under **Finance → Commission changes**. Earnings keep the rate captured with them, so a notice never changes a past or existing transaction.
2. **Central settings** at `/admin/settings` (`operations.manage`): a configuration overview without secrets (environment, payment, notification, storage and scanner providers, document uploads, sign-up mode, how scheduled jobs run), default commission and the number of overrides, active pilot promotions, emirates, categories, approved businesses and tax-rule status. Existing pages for commission rules, emirates, categories, pilot and legal documents are linked from it, not duplicated.
3. **Maintenance mode and feature switches** (`platform_settings`, missing row = default). Every change needs a reason and is audited (`platform.setting_changed`).
   - Switching maintenance on, or new orders or new bookings off, also needs the setting name typed back (`422 CONFIRMATION_REQUIRED`).
   - With maintenance on, every changing request from customers and businesses gets `503 MAINTENANCE` with `Retry-After: 300` and the optional message in English and Arabic. Browsing, admin, payment webhooks, cron, token refresh, sign-out, health, metrics and app error reports keep working. If the setting can't be read, the request goes through, so a settings failure never takes the site down.
   - The seven feature switches are enforced where new activity starts: registration, business creation, checkout quote and order, booking holds, home visits, promotion codes and new reviews. A paused feature gets `503 FEATURE_PAUSED`. Work in progress continues: paid orders, confirmed bookings, refunds and payouts.
   - `GET /v1/platform/status` (no sign-in) tells the apps what is paused. Settings are cached for 5 seconds per instance.
4. **Alerts.** Every 5 minutes:
   - Low stock: the business's inventory team is alerted once per crossing of the threshold. Alerts can be turned off per business.
   - Risk flags for review: 5 payment failures in 24 hours, 3 refunds in 30 days, 5 reviews in 24 hours, or 5 business cancellations in 7 days.
   - Platform health: outbox lag over 15 minutes, failed events, or payments needing attention. At most one warning an hour.

   Risk flags and health warnings reach the admin notification centre. **Nothing is blocked automatically**: an admin dismisses each flag or marks it actioned, with a note, once.

5. **Security incident register** (`incidents.manage`, compliance and operations). Each incident has a severity, whether personal data is involved, and the times it was detected, contained and resolved. The timeline is append-only, every change is audited, and a resolved incident is never reopened.
6. **App error reports.** `POST /v1/client-errors` takes app, platform, version, message, stack and route. No sign-in is needed, it is limited to 30 an hour per IP, and email addresses and phone numbers are removed before storing. Operations see recent reports.
7. **Platform-funded discounts stay disabled by database constraint** (`promo_codes.funded_by = 'business'`, `campaigns.budget_fils IS NULL`) until the founder approves them with a tax adviser's VAT treatment. See [PLATFORM_FUNDED_DISCOUNTS.md](../PLATFORM_FUNDED_DISCOUNTS.md).

## Consequences

- Operations can pause the marketplace or one feature in seconds, with no database edits, and every pause is explained to users and recorded.
- Feature switches are checked per request with a 5-second cache: a change takes up to 5 seconds to reach every instance.
- A business that turns low-stock alerts off is not alerted. The switch has no screen yet; it defaults to on.
