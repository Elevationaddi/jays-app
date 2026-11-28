# 2. Requirements by area

What each area must let people do, with the screens that do it today. The approved sources are docs/01-product.md to docs/05-workflows.md and the founder decisions (docs/FOUNDER_DECISIONS.md). Items marked **not built** were searched for in the code and not found; [13-gaps.md](13-gaps.md) lists them all.

## 2.1 Customer

| Requirement                                                                                                         | Screens                                         | Notes                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Choose Shop Products or Book Services first, as two equal choices, and switch at any time without losing the basket | C-01, switch on C-02, C-09 and the main screens | The switch is a two-option control at the top. Each mode remembers its last screen.                                          |
| Browse without an account; sign in only to check out, book, review or get support                                   | C-01 to C-12 as a guest; C-13 when needed       | After sign-in the person returns to where they were. The guest basket merges into the account basket.                        |
| Choose an emirate; location is optional                                                                             | C-01, C-02, C-09                                | "Use my location" only suggests an emirate; manual choice always works.                                                      |
| Sign in or register with email, verify by code, reset password                                                      | C-13, C-14, C-15                                | Terms acceptance at registration; optional marketing consent is separate. No phone OTP (no SMS).                             |
| Account: profile, language, addresses, links to everything personal                                                 | C-16                                            | Language follows the device until the person picks one.                                                                      |
| Notifications inbox and push permission                                                                             | C-25                                            | Permission is asked only when the person taps "Allow notifications".                                                         |
| Privacy: consents with history, data export, account deletion with a grace period                                   | C-26                                            | Deletion is refused while orders, bookings, returns or business memberships are open; the message says what to finish first. |
| Legal documents and one-tap unsubscribe                                                                             | C-27, C-28, C-29                                | Legal texts show a draft notice until a lawyer reviews them.                                                                 |
| Support tickets with attachments and a conversation                                                                 | C-21, C-22, C-23                                | Attachments wait for the scanner in production.                                                                              |

## 2.2 Products (customer side)

| Requirement                                                                                                                  | Screens          | Notes                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Discover by category, featured stores and products for the emirate                                                           | C-02             | Only approved, listed products appear.                                                                                                        |
| Search with category, brand, price, rating, stock and sort; clear filters                                                    | C-03             | **Not built:** separate category and brand pages.                                                                                             |
| Store page with banner, logo, rating, policies and products                                                                  | C-04             |                                                                                                                                               |
| Product page: images, variant choice, price and sale price, stock, delivery and returns, reviews, add to basket and wishlist | C-05             | A variant must be chosen; out-of-stock cannot be added.                                                                                       |
| Wishlist                                                                                                                     | C-06             | Products only. **Not built:** saved venues.                                                                                                   |
| Basket grouped by store; price changes and stock warnings                                                                    | C-07             | The server reprices; stale items are flagged. **Not built:** promotion codes.                                                                 |
| Checkout: address, delivery option per store, totals with VAT and delivery, then payment                                     | C-08             | No charge before the final total; placing the order is idempotent. **Partial:** card entry with Stripe is not built (mock payment step only). |
| Orders: status per store, tracking, cancel, return within 14 days, review, invoices, help                                    | C-17, C-18, C-24 | Partial refunds show separately.                                                                                                              |

## 2.3 Services (customer side)

| Requirement                                                                                                 | Screens    | Notes                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| Discover venues and home-visit businesses for the emirate, by category                                      | C-09       |                                                                                                                            |
| Search by category, at venue or at home, date and price                                                     | C-10       | **Not built:** map view and distance sorting.                                                                              |
| Venue page: branches, services with duration and price, portfolio, reviews                                  | C-11       | The book button appears only for bookable services.                                                                        |
| Book: add-ons, any or a named professional, date and real time slots, venue or home address, review and pay | C-12       | Slots come from the server; nothing is invented. A slot is held briefly while paying. **Partial:** mock payment step only. |
| Appointments: upcoming and past, details, policy and refund preview, cancel, reschedule, review, help       | C-19, C-20 | Free cancellation up to 24 hours before (proposed, D7); the refund preview is shown before cancelling.                     |

## 2.4 Business product management (Manage Products)

| Requirement                                                                                                              | Screens    | Notes                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------- |
| Product list with review status, stock and price                                                                         | B-10       |                                                                                                      |
| Create and edit products in English and Arabic: category, brand, description, variants, prices, compare-at price, images | B-11, B-12 | Submit for review; no self-approval; review feedback shown.                                          |
| Inventory per variant with reasons; low-stock alerts                                                                     | B-13       | Stock never goes negative; adjustments are transactional.                                            |
| Delivery: fee, free-delivery threshold and lead time per emirate                                                         | B-14       |                                                                                                      |
| Orders: incoming, process, ship with tracking, deliver or cancel                                                         | B-15, B-16 | A business sees only its own part of an order. Tracking is entered by hand (no courier integration). |
| Returns: approve, receive and refund, or reject with a reason                                                            | B-17       | A refund shows as done only when the provider confirms it.                                           |

## 2.5 Business service management (Manage Services)

| Requirement                                                                                                        | Screens    | Notes                                                               |
| ------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------- |
| Calendar by day and week, per branch and staff; blocks; booking detail with check-in, complete, no-show and cancel | B-19, B-20 | The same availability rules as customer booking; no double booking. |
| Services: duration, price, add-ons, staff, cancellation policy, venue or home                                      | B-21, B-22 | Changes never alter paid bookings.                                  |
| Branches: address, opening hours, closures                                                                         | B-23       | An approved branch is needed for public booking.                    |
| Home visits: areas, travel fee, minimum amount, licence; admin approval                                            | B-24       | Travel time is part of availability.                                |
| Portfolio photos                                                                                                   | B-25       |                                                                     |
| Staff: profile, branches, services, weekly shifts, time off                                                        | B-26, B-27 | A professional sees only their own appointments unless given more.  |
| **Not built:** Clients list (own customers, booking history, consent flags)                                        | —          |                                                                     |

## 2.6 Hybrid business

| Requirement                                                                                        | Screens                                                                     | Notes                                                                                                             |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Run products only, services only, or both; activate the second mode later without losing the first | B-04, B-05, B-06                                                            | Each mode is approved separately. A mode not activated shows activation, not a dead end.                          |
| A clear switch between Manage Products and Manage Services                                         | Switch above the workspace tabs on every workspace page; mode cards on B-04 | Built in this round. The tab row shows the shared tabs plus the current mode's tabs; the last mode is remembered. |
| Shared areas for both modes                                                                        | B-08 dashboard, B-09 storefront, B-18 reviews, B-28 finance, B-30 team      | The dashboard shows the figures of the current mode.                                                              |
| Switch between businesses (a person can belong to several)                                         | B-04                                                                        |                                                                                                                   |
| Leave a business                                                                                   | B-04 ("Leave business")                                                     | Built in this round. The only owner cannot leave.                                                                 |

## 2.7 Finance

| Requirement                                                                                                                          | Screens                | Notes                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Business: balance, earnings, commission, payouts, payout account, tax documents                                                      | B-28, B-29             | Payout onboarding through Stripe Connect in test mode. Payout eligible 7 days after delivery or completion, weekly (proposed, D6). |
| Admin: overview, payments, payment detail with events and ledger entries                                                             | A-14, A-15, A-16       |                                                                                                                                    |
| Admin: refunds, payouts with holds and failures, disputes with deadlines                                                             | A-17, A-18, A-19       | Real payouts need founder approval.                                                                                                |
| Admin: reconciliation of provider against ledger; earnings eligibility                                                               | A-20, A-21             |                                                                                                                                    |
| Tax documents: customer invoices, commission invoices, credit notes; draft tax settings                                              | A-22, A-23, B-29, C-24 | Not confirmed by a tax adviser; marked as drafts.                                                                                  |
| Commission: 10% default, overridable; no commission on VAT or delivery; refunds excluded; snapshotted per transaction (proposed, D2) | Shown on B-28 and A-14 |                                                                                                                                    |

## 2.8 Admin

| Requirement                                                                                          | Screens                | Notes                                                             |
| ---------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------- |
| Sign in with password and authenticator code; invitations with authenticator setup                   | A-01, A-02, A-03       | Invite-only.                                                      |
| Dashboard: totals, queues, exports                                                                   | A-04                   |                                                                   |
| Verification: businesses (documents, approve, reject, request changes, suspend), home-visit profiles | A-05, A-06, A-10, A-11 | Every decision needs a reason and is audited.                     |
| Catalogue: products and services review queues                                                       | A-07, A-08, A-09       |                                                                   |
| Bookings and orders across businesses                                                                | A-12, A-13             |                                                                   |
| Finance, commissions, refunds, payouts                                                               | A-14 to A-23           | See 2.7.                                                          |
| Categories, brands and home-page content                                                             | A-28                   |                                                                   |
| Support queue and tickets with internal notes, assignment and resolution                             | A-24, A-25             | Support hours 9 AM to 9 PM, first response within 24 hours (D12). |
| Reviews moderation                                                                                   | A-26                   |                                                                   |
| Notifications delivery log and templates                                                             | A-27                   |                                                                   |
| Legal document versions and drafts                                                                   | A-29, A-30             | Publishing is refused in production before legal review.          |
| Operations: emirates on or off                                                                       | A-31                   |                                                                   |
| Pilot: targets, enrolled businesses, commission waiver                                               | A-32                   | Targets are future goals, not results.                            |
| Security: admin accounts, roles, invitations, suspension, audit log                                  | A-33                   | Suspension built in this round.                                   |
| **Not built:** Customers screen, platform promotions, one Settings screen                            | —                      | See [13-gaps.md](13-gaps.md).                                     |
