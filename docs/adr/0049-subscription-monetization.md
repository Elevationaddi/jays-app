# ADR-0049: Subscription monetization, customer service fee and paid features

- Status: Accepted (founder approved the plan and recommendations M-00 to M-20 on 15 December 2026; tax and legal items still need an adviser before go-live)
- Date: 2026-12-05
- Decision makers: founder (15 December 2026), engineering
- Related: ADR-0007/0018 (D2 commission), ADR-0015 and ADR-0021 (ledger, commission, tax documents), ADR-0034 (pilot promotion), ADR-0041 (five platforms), ADR-0045 (feature switches, commission notices), ADR-0046 (processing fees)

## Context

The founder's brief of 5 December 2026 replaces the 10% merchant commission with business subscriptions (Retail, Services, Complete, Enterprise), a customer-paid platform service fee, a paid add-on and advertising catalogue, bundles, intelligent business tools, and future Personal Shopper and Luxury Gifting modules. The founder asked to see the audit and the decisions before any commercial behaviour changes.

## Decision

The audit is in [docs/monetization/01-PHASE-A-AUDIT.md](../monetization/01-PHASE-A-AUDIT.md), the architecture and phased plan in [02-PHASE-B-COMMERCIAL-ARCHITECTURE.md](../monetization/02-PHASE-B-COMMERCIAL-ARCHITECTURE.md), and the open decisions in [03-DECISIONS-FOR-APPROVAL.md](../monetization/03-DECISIONS-FOR-APPROVAL.md). In short:

1. All prices, rates, limits and feature statuses are versioned, effective-dated rows edited in the admin console; transactions and subscription periods store snapshots.
2. A per-business pricing model (`legacy_commission` or `subscription`) with a cutover time guarantees a sale is never charged both commission and the customer fee. Production stays on `legacy_commission` until the founder approves a cutover.
3. The customer service fee is calculated on the server per line, disclosed before payment, itemised on receipts, posted to its own revenue account, and refunded in proportion.
4. Subscriptions, add-ons and bundles grant features; a server-side entitlement service and guard protect every paid endpoint and background job; usage limits are enforced atomically.
5. Billing goes through a provider interface with the simulated adapter (refused in production) and, if approved, a manual bank transfer adapter. No new payment provider.
6. Only `live` catalogue items can be bought; everything not yet built is Coming Soon. Generative AI is built against a mock provider with credits, budgets and a kill switch, and stays disabled.
7. Personal Shopper and gift arrangements are built behind disabled flags; shoppers are an isolated business mode, florists keep one business record with a partner capability.

## Consequences

- Migrations 0032 onwards (0031 belongs to the demo portal work).
- Tax documents gain JOIE service fee receipts and JOIE subscription invoices, all drafts while `TAX_RULES_APPROVED = false`.
- Launch with real money still needs a payment provider, Vercel Pro, a production database, a tax adviser and legal review.
