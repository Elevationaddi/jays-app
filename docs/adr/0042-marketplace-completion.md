# ADR-0042: Marketplace completion (promotions, discovery, clients, settings, customers)

Status: Accepted. Commercial details marked "proposed" need the founder's confirmation.

Date: 2026-11-29

## Context

The founder's brief of 29 November 2026 approved: category and subcategory pages, brand pages, saved salons and venues, location-based service discovery, product and service promotion codes, business client management, business promotions management, business settings, admin customer management and platform-wide campaigns, built as backend logic and not only screens, keeping the existing shopping and booking architecture.

## Decision

1. **Promotion codes are funded by the business.** A code belongs to one business and applies to products, services or both, as a percentage (up to 90%, optional cap) or a fixed amount, with a minimum spend, a validity window, a total limit and a per-customer limit.
   - **Checkout:** the code applies to that business's part of the basket only. The discount is shared across its lines (largest remainder), VAT is worked out on the price after the discount, free delivery is judged after the discount, and the existing `discount_fils` columns carry it. **Commission is charged on the price after the discount** (the ledger already used line total minus discount minus VAT).
   - **Booking:** the discount comes off the service price only, never add-ons or the travel fee. `bookings.price_fils` is stored after the discount and `bookings.discount_fils` records it, so refunds, commission and the ledger work unchanged.
   - **Limits under concurrency:** the code's row is locked `FOR UPDATE` when an order is placed or a time is held, then usage is counted and the use recorded in the same transaction. Two customers can never both take the last use.
   - **Usage is derived, not stored as a status:** a use counts unless its order failed or expired, or its booking hold expired or was cancelled. A failed payment therefore frees its use with no clean-up job.
   - Refusals name the reason (not found, not started, expired, paused, wrong kind, below minimum, fully used, already used), in both languages.
   - A code's text cannot change once used, an ended code is final, and a code **paused by an admin** cannot be resumed by the business.
2. **Platform-funded discounts are not built.** They change who bears the discount, the VAT base and the ledger, so they wait for a tax adviser's review and a ledger design (FOUNDER_DECISIONS.md). **Campaigns** are therefore platform-run themed periods (mode, emirates, window, draft/active/paused/ended) that businesses join with codes **they** fund. Active campaigns and their offers show on the customer homes.
3. **Saved venues:** a customer saves up to 200 live venues. Unavailable ones stay listed, marked, until removed.
4. **Location discovery without maps (ADR-0041):** `GET /v1/venues` and `GET /v1/services` accept `lat`, `lng`, `radiusKm` and `sort=distance`. Distance is to the nearest active branch with coordinates (haversine in SQL). Without a position, lists use the chosen emirate. Branch coordinates are entered in the business portal.
5. **Category and brand pages** reuse product search with a category (including subcategories) or brand filter. Service search now also includes subcategories. New directories: all categories with subcategories (both modes) and brands A to Z.
6. **Business clients:** derived from paid orders and confirmed (or later) bookings of that business only. Contacts are masked, deleted accounts are excluded, and marketing consent is shown as yes/no without the record. Private notes (no health or sensitive data, as the form says) and up to 10 tags, audited. Roles: owner, manager and scheduler (`clients.view`).
7. **Business settings:** in-app team alerts for new paid orders, new bookings, customer cancellations and new reviews, each switchable and sent only to members whose role can act on them; a default low-stock level for new variants; a support email and phone. Roles: owner and manager (`settings.manage`).
8. **Admin customers:** search by exact email or phone, name prefix or id; masked contacts; counts, consents and open verification requests. **Restrict** ends every session and blocks sign-in (`ACCOUNT_RESTRICTED`, checked only after a correct password so it reveals nothing to a guesser); **reinstate** reverses it. Both need a reason and are audited. Roles: support and operations manage, compliance views.
9. **Promotion moderation:** operations can pause any code with a reason that the business sees.

## Consequences

- Promotions work end to end with simulated payments, including refunds and commission on the net amount.
- Proposed defaults needing confirmation: the 90% cap, 200 saved venues, the per-customer default of 1, and that commission is on the price after a seller-funded discount.
- Web sign-in on the customer web build now survives a reload: the rotating refresh token is kept in `sessionStorage` for that tab (cleared when the tab closes; a reused token revokes the session). Phones still use the secure store.

## Tests

- `packages/domain/src/promotions.test.ts` (8): rounding, caps, minimums, allocation, refusal order, distance.
- `apps/api/src/marketplace/marketplace.int.test.ts` (17): discount with VAT and commission on the net; the last use under two concurrent orders; a use freed by an expired order; refusal reasons; per-customer limit; admin pause; tenant isolation of codes; booking discount; saved venues; distance sort and radius for venues and services; client isolation and notes; settings; team alerts switched off by a setting; default low-stock level; restrict and reinstate; assisted codes with and without email; campaigns.
- `apps/customer/src/state.test.ts`: directory routes keep their mode; saved venues are forgotten on sign-out.
