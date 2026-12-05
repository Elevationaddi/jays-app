# Monetization Phase A: audit of the existing implementation

- Date: 5 December 2026
- Scope: the founder's brief "Monetization, Paid Features, AI Architecture and Future Personal Shopping Expansion" and its "Personal Shopper Revenue Model" update (5 December 2026), checked against `main` at `d95848f` (PR #43) and the workbook `JAYS_2027_Goals_Updated.xlsx`.
- Status: **audit only. No commercial behaviour has changed.** Nothing in this document is founder-approved yet.
- Brand: the product is now JOIE (ADR-0047). The brief says "JAYS". Internal ids stay `jays`. Plan names are configurable, so this audit writes "JOIE Retail" etc. where a customer would see the name (decision M-20).

Read with: [02-PHASE-B-COMMERCIAL-ARCHITECTURE.md](02-PHASE-B-COMMERCIAL-ARCHITECTURE.md) (the plan) and [03-DECISIONS-FOR-APPROVAL.md](03-DECISIONS-FOR-APPROVAL.md) (what the founder must decide).

## 1. Summary

The marketplace already has most of the money plumbing that a subscription model needs: integer-fils money, versioned effective-dated settings, a double-entry ledger, per-line rate snapshots, refund allocation, processing-fee allocation with a configurable bearer, tax documents, weekly payouts, feature switches, audit logs and English/Arabic UI. That is reusable.

What does not exist at all: subscriptions, plans, a feature catalogue, entitlements, recurring billing, a customer-paid service fee, paid advertising, loyalty tools, AI features, financial targets, and personal shopper or florist modules.

There are four things that block a real (not simulated) launch of the new model, independent of code:

1. **No way to collect money.** Only the simulated payment system is approved. Subscriptions, weekly ads, add-ons and customer service fees cannot be charged for real until a payment provider is approved, or the founder approves an interim manual method (decision M-01).
2. **VAT.** On the workbook's own numbers JOIE passes the UAE mandatory VAT registration threshold (AED 375,000 of taxable supplies in 12 months) around **June 2027**. Whether prices and fees are VAT-inclusive or VAT-exclusive moves December 2027 profit by about AED 30,000 a month, and the plan has only AED 1,269 of headroom (section 7).
3. **Vercel Hobby is non-commercial.** Charging businesses needs Vercel Pro (about USD 20 a month per seat), which is an upgrade the founder has not authorized (already recorded in INFRASTRUCTURE_COSTS.md).
4. **Legal review** of the customer service fee disclosure, stored-value-like features (gift cards, loyalty points with money value, prepaid AI credits), advertising disclosure and the personal shopper goods-payment flow.

## 2. What exists and can be reused

| Area               | What exists today                                                                                                                                                                                                                    | Where                                                                        | Reuse for the new model                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Money              | Integer fils everywhere, explicit half-up rounding, BigInt proportional splits, largest-remainder allocation                                                                                                                         | `packages/domain/src/money.ts`, `finance.ts` (`allocateFee`, `proportional`) | As is: fee, discount, refund and bundle allocation                                                          |
| Versioned rules    | Effective-dated rows, "row in force at time T" (`inForce`), never edited after use                                                                                                                                                   | `fee_rules`, `finance_settings`, `feeRuleFor`, `settingAt`                   | Pattern for plan prices, add-on prices, customer fee rules and scheduled price changes                      |
| Rule precedence    | Business + category, then business, then category (nearest ancestor), then platform; by transaction mode                                                                                                                             | `feeRuleFor` (ADR-0021)                                                      | Extend with plan and emirate levels for customer fee rules                                                  |
| Rate snapshots     | Each earning stores rule, rate, base and commission per line (`commission_detail`); later rule changes never touch it                                                                                                                | `merchant_earnings`, `ledger.ts recordEarning`                               | Same snapshot approach for the customer fee on orders and bookings                                          |
| Ledger             | Double-entry, balanced by construction and checked again by the database; accounts `psp_clearing`, `merchant_payable`, `payouts_in_transit`, `platform_commission`, `platform_output_vat`, `unallocated_receipts`, `processing_fees` | `finance.ts postings`, `ledger.ts`                                           | Add revenue accounts for service fees, subscriptions, add-ons, advertising, deferred revenue and AI credits |
| Refunds            | Partial refunds, proportional commission and VAT return, non-commissionable parts (travel, delivery), second approver above AED 500                                                                                                  | `allocateRefund`, refund requests                                            | Add proportional service-fee refunds                                                                        |
| Processing fees    | Per-payment fee schedule (bps + fixed), split across earnings, bearer 0 = JOIE / 1 = merchant, not returned on refunds                                                                                                               | ADR-0046, migration 0027                                                     | Extend so the part of a payment that is JOIE's service fee always carries its own processing share          |
| Tax documents      | Seller invoice to customer, JOIE commission invoice to seller, credit notes, numbering per issuer and year, all marked draft (`TAX_RULES_APPROVED = false`)                                                                          | `tax-documents.ts`, ADR-0021                                                 | Add a JOIE service-fee document to the customer and a JOIE subscription invoice to the business             |
| Payouts            | Weekly run, 7-day eligibility, holds, disputes, negative balance carry, through the provider adapter (no internal escrow)                                                                                                            | `payouts.service.ts`, ADR-0015/0021                                          | Unchanged: merchants keep receiving the full item price                                                     |
| Pilot promotion    | 0% commission for 30 days per approved business, not retroactive, notices at 7 and 1 days                                                                                                                                            | `pilot_promotions`, ADR-0034                                                 | Becomes the template for a "founding business" subscription offer (decision M-09)                           |
| Commission notices | Every rate change that affects a business creates a notice and an in-app message                                                                                                                                                     | ADR-0045                                                                     | Same mechanism announces the switch from commission to subscription                                         |
| Feature switches   | Seven platform switches checked on the server, 5-second cache, reason + audit for every change                                                                                                                                       | `platform_settings`, `feature-switch.guard.ts`                               | Pattern for Coming Soon flags, the AI kill switch and module flags                                          |
| Simulated payments | Intents, signed webhooks, retries, duplicate delivery applied once, refunds                                                                                                                                                          | `simulated-store.ts`, ADR-0041                                               | Add subscription and one-off charge intents to the same simulated provider                                  |
| Promotions         | Business-funded codes and campaigns; platform-funded discounts blocked by database constraint                                                                                                                                        | ADR-0042, ADR-0045                                                           | Fee is calculated after a business-funded discount                                                          |
| Editorial curation | Admin "featured" products and businesses                                                                                                                                                                                             | `featured_items`, `/admin/featured`                                          | Must stay unpaid and separate from paid "Sponsored" placements                                              |
| Segments, clients  | Business client lists and notes                                                                                                                                                                                                      | `/business/.../clients`                                                      | Starting point for CRM and segmentation add-ons                                                             |
| Low-stock alerts   | Alerts once per threshold crossing                                                                                                                                                                                                   | ADR-0045                                                                     | Stays free; a paid "low-stock recommendation" must add reorder suggestions on top                           |
| Audit log, roles   | `audit_log`, admin permissions (`finance.manage`, `finance.view`, `operations.manage`, …), business member permissions                                                                                                               | `access.ts`, `roles.ts`                                                      | New permissions: `billing.manage`, `monetization.manage`, `ads.manage`, `ai.manage`                         |
| Notifications      | In-app only (email inactive, no SMS)                                                                                                                                                                                                 | ADR-0043                                                                     | Reminder add-ons can only notify in the app (decision M-16)                                                 |
| i18n               | English and Arabic messages, RTL in all apps                                                                                                                                                                                         | `packages/i18n`                                                              | Every new screen in both languages                                                                          |
| Business modes     | `shop` and `services`, a business can activate either or both                                                                                                                                                                        | `packages/domain/src/modes.ts`                                               | Retail = shop, Services = services, Complete = both                                                         |

## 3. What does not exist

Searched across `apps/` and `packages/`: no code for subscriptions, plans, entitlements, customer service fees, sponsored placements, loyalty, referral, stamp cards, gift cards, membership, forecasting, AI providers, personal shoppers or florists. The word "subscription" appears only in an unrelated push-notification context.

| Needed                                                                                      | Status      | Notes                                                                                                                             |
| ------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Plans, prices, billing intervals                                                            | Missing     | New tables, versioned like `fee_rules`                                                                                            |
| Business subscriptions and lifecycle (pending, active, grace, suspended, expired, canceled) | Missing     | New                                                                                                                               |
| Recurring billing, invoices to businesses, failed-payment retry                             | Missing     | Needs a payment provider for real money (M-01)                                                                                    |
| Feature catalogue, add-ons, bundles, seats, per-location items                              | Missing     | New                                                                                                                               |
| Server-side entitlement checks                                                              | Missing     | New guard plus a service check for background jobs                                                                                |
| Customer-paid service fee                                                                   | Missing     | New fee engine; checkout totals, receipts, refunds, ledger, documents all change                                                  |
| Mixed product + service checkout                                                            | **Missing** | Today products go through the cart and orders; services go through booking holds. They are two separate payments. See section 5.3 |
| Emirate-level fee overrides                                                                 | Missing     | Branch emirate exists for services; product orders have a delivery emirate                                                        |
| Advertising inventory, scheduling, labels, reporting                                        | Missing     | Editorial `featured_items` exists and must stay separate                                                                          |
| Loyalty, referral, stamp cards, membership, gift cards                                      | Missing     | Several are stored-value-like and need legal review (M-17)                                                                        |
| Group A analytics (forecasts, segmentation, recommendations)                                | Missing     | Data exists in orders, bookings and reviews                                                                                       |
| AI gateway, credits, budgets, kill switch                                                   | Missing     | No AI provider is approved                                                                                                        |
| Financial targets and founder dashboard                                                     | Missing     | Admin finance overview exists (GMV, commission, fees by bearer)                                                                   |
| Personal shopper and gift-arrangement modules                                               | Missing     | New, behind disabled flags                                                                                                        |

## 4. Conflicts between the old model and the new one

| #   | Conflict                          | Today                                                                                        | New brief                                                                                      | Proposed resolution                                                                                                                                                                                                                                   |
| --- | --------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Who pays JOIE                     | Merchant pays 10% commission, deducted from earnings (D2)                                    | Merchant pays a subscription; customer pays a 10-14% service fee on top                        | Per-business **pricing model** switch with a cutover time. Captures after the switch charge 0% commission and add the customer fee. Earlier transactions keep their snapshots. Never both on the same sale (enforced in the fee engine and by a test) |
| C2  | Commission rules and notices      | `fee_rules` drive commission; changing them sends notices                                    | Commission only survives for gift arrangements (10%)                                           | Keep `fee_rules` for history and for the new `gift_arrangement` mode. Do not delete or edit rows. The cutover records the change as a notice                                                                                                          |
| C3  | Pilot promotion                   | 0% commission for a business's first 30 days                                                 | No commission to waive                                                                         | Replace with a founding-business offer on the subscription (M-09). The pilot has not launched and no real business is enrolled, so no promise is broken                                                                                               |
| C4  | Processing fee bearer             | Configurable, default "JOIE", allocation pending (A7)                                        | Workbook assumes JOIE bears 2.9% + AED 1 on the whole checkout, including the merchant's share | Founder decision M-04. December cost in the workbook: AED 116,368 a month                                                                                                                                                                             |
| C5  | Commission base vs fee base       | Commission on the price before VAT, after a business discount, excluding delivery and travel | Fee "added to the purchase"                                                                    | Founder decision M-03 (base before or after VAT)                                                                                                                                                                                                      |
| C6  | VAT on JOIE revenue               | VAT only on commission, and only once `platform_vat_registered` and `PLATFORM_TRN` are set   | Fees, subscriptions, add-ons and ads are all JOIE supplies                                     | Tax adviser. See section 7 for the size of the effect                                                                                                                                                                                                 |
| C7  | Tax documents                     | Seller invoice + JOIE commission invoice                                                     | Customer also receives a JOIE fee charge; businesses receive JOIE subscription invoices        | New document kinds, same draft flag                                                                                                                                                                                                                   |
| C8  | Seats and branches                | Unlimited team members, staff and branches                                                   | Additional Branch AED 99, Additional Staff Account AED 19                                      | Each plan includes a number of seats and branches (M-10). No real businesses exist yet, so demo businesses above the limit are grandfathered                                                                                                          |
| C9  | Low-stock alerts                  | Free                                                                                         | "Low-stock Recommendations" AED 39                                                             | Alerts stay free; the add-on adds reorder suggestions                                                                                                                                                                                                 |
| C10 | Featured                          | Free editorial curation                                                                      | Paid Featured Product / Service / Homepage Spotlight                                           | Paid placements are always labelled "Sponsored / إعلان" and are a separate system. Editorial picks stay free and unlabelled                                                                                                                           |
| C11 | Reminders                         | Notifications are in-app only                                                                | Abandoned cart, rebooking, birthday reminders                                                  | In-app only unless an email channel is approved (M-16)                                                                                                                                                                                                |
| C12 | Gift arrangements vs services fee | Florists would be ordinary service or product sellers                                        | 10% florist commission, no services fee on the arrangement                                     | New `gift_arrangement` transaction mode, excluded from the customer fee, charged 10% commission. The florist stays one business with a partner capability (not a second business)                                                                     |
| C13 | Personal shopper goods            | —                                                                                            | 6% fee on goods + labour, goods reimbursed through JOIE                                        | Handling customer money for third-party goods is the highest-risk flow. Disabled until M-13 and legal review                                                                                                                                          |
| C14 | Workbook source for card rates    | —                                                                                            | Card processing rate cites stripe.com                                                          | Stripe is not an approved platform. Use the rate only as a planning assumption until a provider is chosen                                                                                                                                             |
| C15 | Plan ↔ mode                       | A business can turn on shop or services freely                                               | Retail = products only, Services = services only                                               | Activating a mode the plan does not cover asks the business to change plan; the server refuses listings outside the plan                                                                                                                              |

## 5. Gaps found in the requirements themselves

### 5.1 The 2027 plan only just meets the December target

The workbook's December net profit after the 9% reserve is AED 351,269 against a target of AED 350,000: headroom of **AED 1,269 (0.4%)**. Every month from January to November is below its monthly target. Several open decisions each move December by more than the headroom (section 7). The plan is internally consistent; I recalculated base subscriptions, customer fees, processing, bundles and totals and they match the workbook.

### 5.2 Fees vary by the seller's plan

The same AED 100 item costs the customer AED 112 at a Retail seller and AED 110 at a Complete seller. That is how the brief defines it. It is legal if disclosed, but customers may notice, and a cart with several sellers will show different fee rates. The fee engine handles it; the decision is commercial (M-02).

### 5.3 "Mixed product and service checkout" does not exist yet

Today a customer cannot pay for products and a service booking in one payment. The fee engine will support mixed lines (so it is ready), but building a combined basket touches booking holds, stock reservations and payment intents. I propose to leave the combined basket out of Phase C and treat it as a separate feature (M-12).

### 5.4 Paid features must be operational

The brief forbids charging for features that do not work. Of the 60 priced items, only these have a working base today: storefront, catalogue, inventory, orders, delivery, discounts, reviews, returns, payouts, services, staff, calendars, home services, clients, branches and team members. Everything else in the add-on list must ship as **Coming Soon** until Phases D-F build it, and Group B generative AI must stay Coming Soon until a provider is approved.

### 5.5 Names that say "AI"

Several Group A features are deterministic (statistics and rules). The brief says not to label deterministic features as generative AI. The "AI Intelligence Bundle" mixes both. Proposed display names are in M-19.

## 6. Personal shopper and gifting: risk review

The founder's example: goods AED 5,000, shopper fee AED 350, subtotal AED 5,350, JOIE 6% = AED 321, customer pays AED 5,671 before delivery.

| Item                                                            | AED        | Share of the 321 fee |
| --------------------------------------------------------------- | ---------- | -------------------- |
| JOIE service fee (6%)                                           | 321.00     | 100%                 |
| Card processing on 5,671 at the workbook's 2.9% + AED 1         | −165.46    | 52%                  |
| Refund/dispute reserve at the workbook's 0.8% of GMV (on 5,350) | −42.80     | 13%                  |
| **Left before fraud losses and operating costs**                | **112.74** | **35%**              |

One lost chargeback on an AED 5,000 item wipes out the remaining contribution of about 44 such orders. 6% covers processing and the reserve, but it does not cover fraud on high-value goods. Before activation I recommend (M-13, M-14):

- a per-order goods limit for launch (for example AED 3,000), raised only after real loss data;
- 3-D Secure on every shopping payment, and the customer approves the quote and every substitution in the app before purchase;
- receipt verification and handover evidence before the shopper's labour is released;
- no wallet, no stored value, no internal escrow; goods money flows only through a regulated provider's marketplace product, once one is approved;
- a lawyer's view on whether collecting money for goods bought by a third party needs any licence.

The florist commission (10% of AED 750 = AED 75) is simple and low risk: it is the existing commission engine with a new transaction mode.

## 7. VAT and processing: effect on the December 2027 plan

Using the workbook's December figures (customer fees AED 378,200; subscriptions + add-ons + ads AED 301,213):

| If…                                                                                             | December effect (after 9% reserve)                      | Plan result                                                |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Fee is calculated on the price **before** VAT (all sellers VAT-registered)                      | about −AED 16,400                                       | Misses target                                              |
| Customer fee is shown VAT-**inclusive** once JOIE is VAT-registered (JOIE pays 5/105 out of it) | about −AED 16,400                                       | Misses target                                              |
| Subscription, add-on and ad prices are VAT-inclusive                                            | about −AED 13,100                                       | Misses target                                              |
| Merchant bears processing on their share instead of JOIE                                        | about +AED 95,000 (JOIE keeps only its own fee's share) | Comfortably above, but weakens the "no commission" message |
| Annual plans priced at 10× monthly (16.7% off) taken by 30% of businesses                       | about −AED 7,000                                        | Misses target                                              |

Recommendation (M-05): quote business prices **excluding VAT** (AED 199 + VAT), and show the customer fee **plus VAT** on the receipt once JOIE is registered, as the workbook implicitly assumes. A UAE tax adviser must confirm.

## 8. Platform and infrastructure check

| Need                                         | Approved platform                       | Gap                                                                                                                          |
| -------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Hosting the new screens and APIs             | Vercel                                  | Hobby is non-commercial; Pro needed before charging anyone (not authorized)                                                  |
| Database tables                              | Render Postgres (staging), local Docker | Production database not authorized (about USD 22/month on Render)                                                            |
| Recurring billing and one-off charges        | None                                    | Payment provider not approved; simulated only (M-01)                                                                         |
| Scheduled renewals, ad expiry, credit resets | Vercel cron + request ticks (ADR-0044)  | Hobby allows one cron a day; renewals work with request ticks and a daily sweep. Fine for staging                            |
| Group A analytics                            | Postgres + API functions                | No extra compute expected at pilot scale; forecasts run as nightly batch inside the daily cron. Re-measure at 500 businesses |
| Live generative AI                           | Claude (Anthropic API)                  | API usage is billed separately from the Claude subscription; it needs a Console account and the founder's approval (M-15)    |
| Personal shopper receipts and photos         | Vercel Blob (private)                   | Scanner hosting is still a production blocker (ADR-0048)                                                                     |

## 9. Required migrations (proposed, not written)

Numbering starts at 0032 (0031 is reserved by the demo portal work). Every migration must run on an empty database, because the staging reset rebuilds the schema.

1. `0032_billing_catalog`: plans, features, add-ons, bundles, bundle components, versioned prices, plan feature limits.
2. `0033_customer_service_fees`: customer fee rules (scope, mode, bps, min, max, effective time), fee snapshot columns on orders, merchant orders, order items and bookings, new ledger accounts, `pricing_model` per business with cutover time.
3. `0034_business_subscriptions`: subscriptions, items, status history, invoices to businesses, billing payments, idempotent billing events, entitlement overrides, usage counters.
4. `0035_advertising`: placements, inventory and capacity, bookings, schedules, aggregated performance counters.
5. `0036_financial_targets`: targets by metric, month and division, imported from the workbook, editable.
6. `0037_ai_credits`: credit accounts, credit ledger (reserve, settle, release), budgets, request log (metadata only), kill switch setting.
7. `0038_personal_shopper` and `0039_gift_partners`: disabled modules (Phase G).

## 10. Coordination

- The "Build unified JAYS demo portal" thread owns migration 0031, ADR-0050, auth, staging, demo seed and the app root layouts. This work will not touch those files; demo data for plans is added after that PR merges.
- PR #33 stays held by the founder and is not touched.
