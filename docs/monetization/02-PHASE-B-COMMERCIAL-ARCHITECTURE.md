# Monetization Phase B: commercial architecture and implementation plan

- Date: 5 December 2026
- Status: **proposed**. Phases C-I start only after the founder approves this plan and answers the blocking decisions in [03-DECISIONS-FOR-APPROVAL.md](03-DECISIONS-FOR-APPROVAL.md). Recorded as ADR-0049 (Proposed).
- Built on: [01-PHASE-A-AUDIT.md](01-PHASE-A-AUDIT.md).

## 1. Principles

1. **Configuration, not code.** Every price, rate, limit, included quantity and feature status is a versioned database row with an effective time, edited in the admin console with a reason and an audit entry. Code holds only defaults used to seed staging, marked "proposed".
2. **History never changes.** Each order, booking, invoice and subscription period stores a snapshot of the price or rate it was charged under. A price change applies from its effective time onwards; scheduled changes are rows with a future effective time.
3. **One fee model per sale.** A sale is charged either the legacy merchant commission or the new customer service fee, never both. The fee engine enforces this and a test proves it for every transaction mode.
4. **The server decides.** Totals, fees, entitlements, usage limits and AI budgets are computed on the server inside the same database transaction as the action they protect. Hiding a button is only for comfort.
5. **Nothing paid unless it works.** Each catalogue item has a status: `live`, `coming_soon` or `disabled`. Only `live` items can be bought. Coming Soon items show in the catalogue with a label and no price button.
6. **Simulated money only.** All charges go through the payment adapter. Today that is the simulated provider, which production refuses. No new provider is connected.
7. **Merchant funds are never held hostage.** An unpaid subscription can pause new sales, but never withholds payouts for sales already made.

## 2. Pricing model and catalogue

### 2.1 Catalogue structure

| Entity                      | Purpose                                         | Key fields                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `billing_features`          | Atomic capabilities, used by entitlement checks | `key` (e.g. `ads.local_area_boost`, `insights.forecasting`), group, status (`live` / `coming_soon` / `disabled`), `generative_ai` flag, display names en/ar                                                       |
| `billing_products`          | What a business can buy: plan, add-on, bundle   | `kind` (`plan`, `addon`, `bundle`), `key`, mode coverage (shop / services / both), status, display names en/ar                                                                                                    |
| `billing_product_features`  | Which features a product grants, with limits    | product, feature, limit (null = unlimited), period                                                                                                                                                                |
| `billing_bundle_components` | Products a bundle contains                      | bundle, component product                                                                                                                                                                                         |
| `billing_prices`            | Versioned prices                                | product, interval (`month`, `year`, `week`, `campaign`, `one_time`), unit (`business`, `seat`, `branch`, `location`, `area`), amount in fils, `from_price` flag (for "from AED X"), VAT treatment, effective time |
| `plan_inclusions`           | What a base plan includes                       | plan, included seats, branches, areas                                                                                                                                                                             |

Plans map to modes: Retail covers `shop`, Services covers `services`, Complete covers both. Enterprise is a plan with status `coming_soon` and a "from" price; when enabled, an admin sets its custom price as a business-specific price override.

### 2.2 Proposed seed prices (staging only until approved)

All in AED, as in the brief. VAT treatment pending (M-05).

**Plans:** Retail 199/month or 1,990/year; Services 299 / 2,990; Complete 399 / 3,990; Enterprise from 1,999/month (Coming Soon).

**Customer service fee:** Retail 12% (products); Services 14% (services); Complete 10% (products) and 12% (services). Minimum and maximum fees exist as settings but are **disabled** (null) unless approved.

**Advertising and visibility:** Local Area Boost 99/month; Category Spotlight 159/month; Sponsored Search 139/month; Homepage Spotlight 299/week; Featured Product 59/week; Featured Service 79/week; Additional Area Promotion 59/month; Targeted Customer Campaign 99/campaign; Seasonal Campaign 199/campaign; Social Media Promotion from 399; Custom Homepage Banner 599/week; New Business Spotlight 119/week; Sponsored Recommendations 159/month; Exclusive Category Sponsorship from 1,499/month; Exclusive Area Campaign from 1,999/month; Featured Brand Campaign from 2,499; Major Seasonal Sponsorship from 4,999; Platform-wide Brand Campaign from 9,999.

**Intelligent business tools:** AI Business Assistant 99; AI Product Description Generator 39; AI Service Description Generator 39; AI Marketing Content Generator 79; AI Campaign Planner 79; Sales and Demand Forecasting 119; Inventory Recommendations 79; Customer Insights 99; Pricing Recommendations 79; AI Customer Support Assistant 159; Appointment Optimization 79 (all per month).

**Loyalty and retention (per month):** Loyalty Points 79; Digital Stamp Cards 39; Customer Membership Programs 99; Referral System 59; Birthday Offers 39; Abandoned Cart Reminders 59; Rebooking Reminders 59; VIP Customer Segmentation 79; Personalized Offers 79.

**Advanced business management (per month):** Additional Branch 99 (per branch); Additional Staff Account 19 (per seat); Advanced Staff Reporting 59; Advanced Financial Reporting 79; Advanced Inventory Management 79; Low-stock Recommendations 39; Staff Commission Management 59; Attendance Management 79; Advanced CRM 99; Branded Gift Cards 39; Custom Storefront 79; Additional Admin Permissions 39; Priority Support 79.

**Bundles (per month):** Growth 359; AI Intelligence 299; Customer Loyalty 199; Business Pro 239; Ultimate Growth 799 (contains the four bundles).

**AI credit top-ups (prepaid, proposed direct-cost ceilings):** 49 (ceiling 10), 99 (20), 199 (40), 499 (100). Credit conversion not finalized (M-15).

**Personal shopper (Coming Soon):** subscription 299/month or 2,990/year; Additional City Coverage 99/month; Featured Personal Shopper 199/month; Priority Local Visibility 149/month; Homepage Spotlight 299/week; Advanced Shopper Analytics 79/month. Personal shopping service fee 6% (customer-paid). Florist arrangement commission 10% (merchant-paid). Any commission on shopper labour: configurable, disabled.

### 2.3 Proposed bundle contents

| Bundle                 | Features granted                                                                                                                                                                                                                                                    | Notes                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Growth (359)           | Local Area Boost, Sponsored Search, Category Spotlight, 1 Targeted Customer Campaign a month                                                                                                                                                                        | Separately 99 + 139 + 159 + 99 = 496                                           |
| AI Intelligence (299)  | Customer Insights, Sales and Demand Forecasting, Inventory Recommendations, Pricing Recommendations, Appointment Optimization; generative tools and AI Business Assistant **only once live AI is approved**, with a monthly AI budget ceiling of AED 50 direct cost | Until live AI: sold as "Intelligence Bundle" with Group A features only (M-19) |
| Customer Loyalty (199) | Loyalty Points, Digital Stamp Cards, Referral System, Birthday Offers, Rebooking Reminders, Abandoned Cart Reminders                                                                                                                                                | Membership programs and gift cards excluded pending legal review (M-17)        |
| Business Pro (239)     | Advanced Financial Reporting, Advanced Staff Reporting, Advanced CRM, Advanced Inventory Management, Low-stock Recommendations                                                                                                                                      | Staff features only for service-capable plans                                  |
| Ultimate Growth (799)  | All four bundles                                                                                                                                                                                                                                                    | Separately 1,096                                                               |

**No double charging.** The entitlement resolver works on features, not products. When a business buys a bundle, the configurator shows any add-on it already pays for that the bundle covers, and offers to remove it at the end of its current period, with the remaining days credited (M-08). The server refuses to sell a new add-on whose every feature is already granted.

## 3. Customer service fee engine

### 3.1 Calculation

For each line in a quote (product line or service booking):

1. Find the seller's pricing model at the quote time. Legacy sellers are charged commission as today and no customer fee. New-model sellers get the fee.
2. Find the fee rule in force, most specific first: **business + category → business → plan + category → category → emirate → plan + mode → platform + mode**. Emirate is the branch emirate for services and the delivery emirate for products. (Exact precedence is decision M-06.)
3. Fee base = line price after any business-funded discount, excluding delivery, travel fees, tips and the fee itself (before or after VAT: M-03).
4. Fee = base × rate, rounded half-up to the fils, per line. Then apply the per-order minimum and maximum if enabled.
5. VAT on the fee: none until JOIE is VAT-registered; afterwards per the tax adviser (M-05).

The quote returns, per seller and in total: items, discounts, delivery, travel, **JOIE service fee** (with rate), VAT, total. The same function runs at quote and at order placement inside the order transaction, and the order stores the snapshot (rule id, rate, base, fee, VAT) per line. A changed rule between quote and order makes the order endpoint return `409 PRICE_CHANGED` with the new quote, so the customer never pays a figure they did not see.

### 3.2 Disclosure

- Product and service pages show "+ JOIE service fee x%" next to the price.
- Cart, checkout and booking summary show the fee as its own line before payment, in English and Arabic.
- Receipts, the customer's order page and documents show it as a separate line from the seller's items.

### 3.3 Ledger and documents

New accounts: `platform_service_fee` (revenue), `platform_service_fee_vat` (liability once registered).

At capture, per payment: Dr `psp_clearing` total; Cr `merchant_payable` (seller items, unchanged), Cr `platform_service_fee`, Cr VAT accounts. The merchant's earning is unaffected by the fee: the merchant keeps receiving the full item price, minus only a processing fee if the founder chooses that (M-04).

Processing: the processing fee on a payment is split between JOIE's service fee and each merchant's share in proportion to the amounts (existing largest-remainder method). JOIE always bears the processing on its own fee; the merchant share follows the bearer setting.

Documents: the seller's invoice to the customer stays as it is; a new **JOIE service fee receipt** (tax invoice once registered) is issued to the customer for the fee, numbered `JSF-YYYY-NNNNNN`; credit notes `JSC-…` on refunds. All carry the draft flag until tax rules are approved.

### 3.4 Refunds, cancellations, disputes

Proposed (M-07):

- A refund returns the fee in proportion to the refunded item amount (partial refunds included). The refund that empties a line returns whatever fee is left, so no fils is stranded.
- A booking cancelled by the business, or by the customer inside the free window, refunds the full fee. A late cancellation or no-show keeps the fee in the same proportion as the retained service price.
- A lost dispute reverses the fee in the same proportion.
- Processing fees are not returned (as today, ADR-0046).

### 3.5 Cutover and history

- `businesses.pricing_model` (`legacy_commission` or `subscription`) plus `pricing_model_since`. Captures after `pricing_model_since` use the new model. Orders placed before and paid after the switch keep the model they were quoted under (the order snapshot wins).
- The switch writes a commission notice and an audit entry. Default stays `legacy_commission` for every business until the founder approves the cutover; staging demo businesses can be switched for testing.

## 4. Subscriptions, billing and entitlements

### 4.1 Subscription lifecycle

States: `pending` (created, first payment not confirmed) → `active` → `past_due` (payment failed, inside grace period) → `suspended` (grace ended) → `canceled` (by the business, effective at period end) → `expired` (period ended without renewal). Every transition is a row in `subscription_events` with who, why and the payment or webhook reference.

| Rule                                | Proposed default (configurable)                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Intervals                           | Monthly and annual                                                                                                                   |
| Grace period after a failed renewal | 7 days, with in-app notices on days 0, 3 and 6                                                                                       |
| During grace                        | Everything keeps working                                                                                                             |
| Suspended                           | New orders and bookings paused, listings hidden from search. Existing orders, bookings, refunds and **payouts continue**             |
| Upgrade                             | Immediate; the unused part of the current period is credited against the new price (M-08)                                            |
| Downgrade                           | At the end of the current period; the server checks that listings and seats fit the new plan first                                   |
| Cancellation                        | At the end of the paid period; annual plans per M-08                                                                                 |
| Scheduled price change              | New price row with a future effective time; existing subscribers move at their next renewal after a notice period (proposed 30 days) |
| Founding-business offer             | Replaces the pilot 0% commission (M-09)                                                                                              |
| Business overrides                  | Per-business price, limit or feature grant with reason, expiry and audit                                                             |

### 4.2 Billing

- `billing_invoices` (JOIE → business, numbered `JSI-YYYY-NNNNNN`, draft flag until tax approval) with lines for the plan, add-ons, seats, campaigns and credits.
- Charges go through a new `BillingProvider` interface with two adapters: the **simulated** one (default, refused in production) and, if approved, a **manual bank transfer** adapter where finance records the received transfer with a reference and a second approver (M-01). No card data is ever stored.
- Webhooks and manual confirmations are idempotent: unique `(provider, event_id)`, applied once, inside the same transaction as the state change.
- Ledger: Dr `business_receivable`, Cr `subscription_revenue` / `addon_revenue` / `advertising_revenue`; annual prepayments go to `deferred_revenue` and are released monthly; AI top-ups go to `ai_credit_liability` and are released as credits are used or expire.
- Subscription fees are never deducted from merchant payouts unless the founder approves that and the merchant agreement allows it (M-01, option C).

### 4.3 Entitlements

- `EntitlementService.resolve(businessId, at)` returns the set of feature keys with limits, from: active/grace subscription → plan features → add-on items → bundle components → overrides; minus features whose catalogue status is not `live`. Cached for 5 seconds per instance and invalidated on change.
- HTTP endpoints use `@RequiresFeature('key')`, which returns `402 FEATURE_NOT_INCLUDED` (with the products that include it) or `403` for permission problems.
- Background jobs and services call `entitlements.assert(trx, businessId, key)` inside their transaction, so a job never runs for a business that lost the feature.
- Usage limits (`usage_counters`, unique per business, feature and period) are incremented with `UPDATE … WHERE used < limit RETURNING`, so two concurrent requests can never pass a limit.
- Existing core features are granted by every plan that covers their mode, so no current screen loses functionality.

### 4.4 Business portal

New **Plan & billing** area:

- Current plan card: what is included, transaction fee rates, renewal date, status.
- Configurator: base plan (monthly/annual), add-ons by group, bundles, seats and branches, live total per period, what bundles replace; Coming Soon items shown but not selectable.
- Feature marketplace with what each feature does.
- Invoices, payment history, AI usage remaining.
- English and Arabic, RTL, JOIE design tokens.

## 5. Advertising

- `ad_placements`: slot type (home spotlight, category spotlight, search, local area, recommendations, banner, new business), scope (emirate, area, category), capacity per period, status.
- `ad_bookings`: business, placement, product/service/business target, start and end, status (`scheduled`, `live`, `ended`, `canceled`), price snapshot, creative (reviewed by an admin for banners).
- Eligibility: approved business, active subscription, listing approved and in stock or bookable, no open risk flag.
- Booking takes a row lock on the placement and period and checks capacity in the same transaction, so a slot cannot be oversold.
- Display: every paid placement carries "Sponsored / إعلان". Editorial picks stay separate. Ads never change review scores, verification badges or ratings, and nothing can buy those.
- Local targeting uses only the customer's selected area or a location they consented to share. Targeted campaigns go only to customers with marketing consent (D15).
- Reporting: impressions and clicks counted as daily aggregates per booking (no per-customer tracking), plus orders and bookings attributed within 7 days.

## 6. Intelligent features

### 6.1 Group A (no external AI; can ship in Phase E)

Deterministic and statistical features built in SQL and TypeScript, labelled "Insights" or "Smart", never "AI":

| Feature                                     | Method                                                                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Sales insights, automated reports           | Period comparisons, top items, conversion by step                                                                      |
| Customer segmentation, VIP, repeat analysis | RFM scoring (recency, frequency, monetary) per business                                                                |
| Demand forecasting                          | Weekly seasonal moving average with exponential smoothing; shown with a range, hidden when there is too little history |
| Inventory and low-stock recommendations     | Forecast demand × lead time + safety stock → reorder quantity                                                          |
| Appointment optimization                    | Utilisation by staff and hour, gaps, no-show rates, suggested opening-hour changes                                     |
| Pricing insights                            | Price position within the category (percentiles), discount effect                                                      |
| Recommended promotions                      | Rules on slow movers, quiet hours and lapsed clients                                                                   |
| Product and nearby business recommendations | Co-purchase counts and category affinity; distance only from a selected or consented location                          |
| Personal shopper matching                   | Filters and scoring on city, specialty, rating and availability (Phase G)                                              |
| FAQ support                                 | Searchable FAQ with keyword matching in English and Arabic                                                             |
| Marketing templates                         | Fill-in templates in English and Arabic                                                                                |

All run inside existing Postgres and Vercel functions; nightly jobs run in the daily cron. No infrastructure change is expected at pilot scale.

### 6.2 Group B (live generative AI, built disabled)

- An internal `AiProvider` interface with a **mock** adapter (default) and an Anthropic adapter that is present but refuses to start without the provider setting naming Anthropic, an API key, the code constant `AI_LIVE_APPROVED` set to true ( changed only by a founder ADR) and the kill switch off.
- Every request: entitlement check → per-business rate limit → input and output size limits → **atomic credit reservation** (worst-case cost) against the business's credits and the platform's global monthly budget → call → settle the actual cost and release the rest → log metadata (no prompt text unless the business opts in to support logging).
- Merchant isolation: the context sent to the model is built only from the requesting business's own data by server code; the model receives no tools that read other businesses or move money. Output is a draft the merchant edits and saves.
- No automatic overage. When credits or the budget run out, the request is refused with a clear message.
- Kill switch: a platform setting that stops all AI calls within 5 seconds.

### 6.3 Live AI cost estimate (to verify before approval)

Prices from Anthropic's published list as cached on 3 November 2026; they must be re-checked on the day the founder considers approval. USD → AED at 3.6725.

| Model             | Input / output per million tokens | Typical assistant request (4,000 in, 700 out, half cached) | Requests inside the AED 50 ceiling |
| ----------------- | --------------------------------- | ---------------------------------------------------------- | ---------------------------------- |
| Claude Haiku 5.5  | USD 0.10 / 0.50                   | about AED 0.002                                            | about 24,000                       |
| Claude Sonnet 5.5 | USD 2 / 10                        | about AED 0.04                                             | about 1,200                        |
| Claude Opus 5.5   | USD 4 / 20                        | about AED 0.08                                             | about 600                          |

A product description (1,000 in, 400 out) on Sonnet 5.5 costs about AED 0.02. Thinking tokens are billed as output, so real costs may be 1.5× these. Batch processing (reports) costs half. Live AI also needs a separate Anthropic API (Console) account with its own billing, which is not covered by the Claude subscription and needs approval (M-15).

## 7. Personal shopper and gifting (Phase G, disabled)

- Personal shoppers are an **isolated extension of the business role**: a new business mode `shopper` with its own onboarding (identity, licence where applicable, admin approval), reusing tenant isolation, KYC documents, payouts and the ledger. A shopper subscription (299/2,990) is required before seeing requests, quoting or accepting jobs; the server checks it on every shopper endpoint.
- Florists are existing businesses with a **gift arrangement partner** capability approved by an admin. They stay one business with one subscription; the arrangement is a separate transaction mode `gift_arrangement` with 10% merchant-paid commission and no customer service fee.
- Request → quote → customer approval → purchase → receipt upload → handover (shopper → florist → recipient) with photos and timestamps in a chain-of-custody log → completion → dispute window.
- Ledger lines kept separate: goods reimbursement, shopper labour, JOIE 6% fee, arrangement value, JOIE 10% commission, florist earnings, delivery, processing, refunds, VAT.
- 6% base = approved goods + shopper fee + approved extra purchases; excludes delivery, tips, arrangements and taxes. Example: 5,000 + 350 = 5,350 × 6% = 321 → 5,671 before delivery.
- Customer app: a Coming Soon preview and an optional "notify me" registration (stored with consent). No purchases or subscriptions are accepted while the flag is off; the server refuses them even if the screen is reached.
- Activation requires M-13 (goods payment flow), M-14 (limits) and legal review.

## 8. Admin console

New or extended sections: Plans; Feature catalogue; Add-on prices; Bundles; Feature permissions and Coming Soon flags; Service fee rules (by plan, category, emirate, business) with a preview calculator; Business pricing overrides; Advertising inventory and schedule; Subscription analytics (MRR by plan and add-on, new, churned, retained, ARPA); Customer acquisition and retention; Revenue by category, plan and add-on; Weekly advertising sales; Processing, refund and dispute costs; AI usage, budget and margin; Infrastructure expense entries; Personal shopper and florist approvals (disabled until Phase G); Financial goals; Audit log filters.

**Founder dashboard:** actual against the 2027 workbook targets per month, with targets editable (imported from the workbook into `financial_targets`). Separate, clearly labelled figures: marketplace GMV, merchant funds payable, base subscription MRR, add-on MRR, advertising income, customer service fees, total platform revenue, processing and operating costs, estimated tax reserve, net operating profit, and actual vs plan. Revenue is never shown as profit. The personal shopper division has its own targets and actuals and is excluded from the core 500-business and AED 350,000 goals.

## 9. Implementation plan (after approval)

Each step is one PR with migrations, tests, OpenAPI update, English/Arabic strings and a docs update. Lint, typecheck and the full test suite run before each merge.

| Phase | PR    | Content                                                                                                                           | Changes commercial behaviour?           |
| ----- | ----- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| C     | C1    | Catalogue, versioned prices, admin catalogue screens, seed from section 2.2 as staging data                                       | No (nothing is sold)                    |
| C     | C2    | Customer fee engine, quote/order/booking snapshots, receipts, refunds, ledger, documents, `pricing_model` switch (default legacy) | Only for businesses switched on staging |
| C     | C3    | Subscriptions, billing provider (simulated), invoices, grace and suspension, entitlement service and guard, usage counters        | Staging only                            |
| C     | C4    | Business portal Plan & billing and configurator; customer fee disclosure in the customer app                                      | Staging only                            |
| D     | D1    | Add-on and bundle purchase flow, overlap handling, seats and branches limits                                                      | Staging only                            |
| D     | D2    | Advertising inventory, booking, sponsored labels, reporting                                                                       | Staging only                            |
| D     | D3    | Monetization admin analytics and founder dashboard with workbook targets                                                          | No                                      |
| E     | E1-E3 | Group A insights, loyalty tools (in-app), reminders (in-app)                                                                      | Staging only                            |
| F     | F1    | AI gateway, mock provider, credits, budgets, kill switch, UI marked "preview"                                                     | No live AI                              |
| G     | G1-G2 | Personal shopper and gift arrangement modules behind disabled flags                                                               | No                                      |
| H     | H1    | Integration, security, financial reconciliation and regression suite; ledger balances to the fils across all scenarios            | No                                      |
| I     | I1    | Deployment readiness report, cost estimates, open decisions, launch blockers                                                      | No                                      |

Nothing is deployed to production, no provider is connected and no real money moves at any step.
