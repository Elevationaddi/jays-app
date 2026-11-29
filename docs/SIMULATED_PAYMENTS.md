# Simulated payments: how to test them

JAYS uses a **simulated payment system** until a regulated payment provider is explicitly authorized ([ADR-0041](adr/0041-five-approved-platforms.md)). It behaves like a real provider from the API's point of view, but:

- it **collects no card data**: no card number, expiry or security code is ever asked for;
- it **moves no money**: there is no bank, no custody and no escrow;
- **production refuses it**: `PSP_PROVIDER=mock` and `MOCK_PAYMENT_OUTCOMES=true` are rejected with `APP_ENV=production`.

Every screen that uses it says so ("Simulated payment for testing: no card is asked for and no money moves").

## How it works

1. Placing an order or holding a booking creates a payment intent, stored in PostgreSQL (`simulated_psp_objects`). Stock and the time slot are locked in the same transaction as usual.
2. The customer chooses an outcome on the simulated payment step (`POST /v1/mock-psp/intents/{id}/confirm`).
3. The outcome becomes a **signed webhook** (`PSP_WEBHOOK_SECRET`) stored in `simulated_psp_events`. The API delivers it to its own webhook endpoint, which checks the signature exactly as it would for a real provider.
4. If delivery fails, the minute cron retries with back-off. A webhook delivered twice is applied once.
5. The order becomes paid (or failed), the ledger records the sale, VAT and commission, and the business is notified in-app.

Because everything lives in PostgreSQL, it works across Vercel function instances.

## Outcomes you can test

`success` is always allowed. The others need `MOCK_PAYMENT_OUTCOMES=true` (set on staging).

| Outcome     | What happens                                                                        | What to check                                                                 |
| ----------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `success`   | A signed "succeeded" webhook marks the order paid or the booking confirmed          | Order or booking shows paid; the business gets an Alert; the ledger balances  |
| `fail`      | A "failed" webhook: the order fails, stock returns, the promotion code use is freed | The app shows the decline; stock is back; the code can be used again          |
| `timeout`   | No webhook at all, as if the customer closed the page                               | After the hold expires, the order expires and stock and the code are released |
| `duplicate` | The same webhook is sent twice                                                      | The order is paid once; one ledger entry                                      |

## End-to-end checks on staging

1. **Order:** sign in as the demo customer, add products from two businesses, apply a demo code (for example `DEMO01GLOW`), and pay with **success**. The discount applies only to that business's lines, VAT is on the discounted price, and the admin ledger shows commission on the price after the discount.
2. **Decline:** repeat with **Simulate a declined payment**. The order stays unpaid and the code is not used up.
3. **Refund:** as the business owner, open the paid order and refund one line. A signed refund webhook updates the order; two refunds can never exceed the amount paid.
4. **Booking:** book a service with a `…SPA` code. The discount comes off the service price only, never add-ons or the travel fee.
5. **Pilot promotion:** for a business in its first 30 pilot days, commission is 0%; afterwards 10% (ADR-0034).
6. **Disputes, holds and payouts:** in the admin console, **Finance** lets finance admins record a dispute, place and release holds, run a weekly payout and a reconciliation. Payouts are simulated records, not bank transfers.

## What it cannot tell you

- How a real provider's card page, 3-D Secure or bank decline messages look.
- Real settlement timing, fees or chargebacks.
- Whether a provider will accept JAYS's funds flow in the UAE.

These need a regulated provider, explicitly authorized by the founder, and a new ADR. The Stripe adapter is kept as an inactive option (`PSP_PROVIDER=stripe`).
