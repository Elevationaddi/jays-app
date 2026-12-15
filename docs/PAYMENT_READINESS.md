# Payment readiness

Market readiness audit, 30 November 2026. Part of [MARKET_READINESS_AUDIT.md](MARKET_READINESS_AUDIT.md). No provider account was registered or activated for this audit.

## 1. Direct answers

| Question                                                     | Answer                                                                                                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What payment functionality exists?                           | A complete payment flow in code: quotes, orders, booking holds, payment intents, signed webhooks, refunds (partial and full), disputes, holds, weekly payouts, reconciliation |
| What has only been simulated?                                | **All of it.** `PSP_PROVIDER=mock` stores fictional payments in PostgreSQL. No card is collected and no money moves                                                           |
| What has been tested with real providers?                    | **Nothing.** The Stripe adapter has unit tests with Stripe faked; its provider tests (`pnpm --filter @jays/api test:providers`) have never run because there are no keys      |
| Can customers actually pay for products?                     | **No**                                                                                                                                                                        |
| Can customers actually pay for appointments?                 | **No**                                                                                                                                                                        |
| Does multi-merchant checkout work with real payments?        | **No.** It works with simulated payments: one payment split into one sub-order per business, verified end to end locally                                                      |
| Can businesses receive actual payouts?                       | **No.** Payouts are database records with `provider = 'mock'`                                                                                                                 |
| Can refunds be returned to customers?                        | **No.** Refunds are simulated; the refund logic (locks, limits, dual approval above a threshold) is real and tested                                                           |
| Are disputes and chargebacks supported?                      | **Only as manual admin records.** No provider dispute feed or evidence submission exists                                                                                      |
| Are Apple Pay and Google Pay supported?                      | **No.** They would come from the provider's hosted payment page                                                                                                               |
| Does reconciliation work with real transactions?             | **No.** It reconciles against the simulated provider's event log. Real settlement reports and fees are not handled                                                            |
| Are real commercial payments possible on the five platforms? | **No.** Claude, ChatGPT, Vercel, GitHub and Render are not licensed payment processors. A regulated provider is unavoidable                                                   |

## 2. What the code already does (and is reusable with a real provider)

- **Checkout:** a quote is priced on the server, then an idempotent order locks stock (row locks) and creates one payment for all businesses in the basket. A failed or expired payment releases stock and promotion-code uses.
- **Bookings:** a hold locks the slot (a PostgreSQL exclusion constraint prevents overlaps, including travel buffers), then payment confirms it.
- **Webhooks:** signature checked over the raw body, applied once (idempotent), retried with back-off by the minute cron.
- **Ledger:** double-entry, append-only, with a trigger that refuses unbalanced entries. Commission is snapshotted per transaction, on the price after a business-funded discount, excluding VAT, delivery and travel fees. Pilot businesses pay 0% for their first 30 days, recorded at capture.
- **Refunds:** the payment row is locked so two refunds can never exceed the captured amount; refunds above a threshold need a second admin.
- **Payouts:** weekly, for earnings eligible 7 days after delivery or completion, minus refunds, holds and disputes; a negative balance carries forward.
- **Reconciliation:** compares provider events with the ledger by day and replays missing webhooks.
- **Stripe adapter (inactive):** Connect onboarding links, hosted card entry page (`/pay`), test-mode guard that refuses live keys.

## 3. Why a regulated provider is required

1. Accepting card payments needs an acquiring relationship with card schemes, which only licensed processors have.
2. JAYS's approved model (decision D3) is a **disclosed intermediary, not merchant of record**: each business sells, and JAYS takes a commission. Collecting money for many merchants and paying it out is a regulated retail payment service in the UAE (Central Bank of the UAE). Holding that money in a JAYS bank account and paying merchants by hand would be unauthorized custody. The founder ruled this out, and this audit agrees.
3. The safe pattern is **split settlement**: the provider collects the customer's payment, pays each merchant's share to the merchant's own verified account, and pays JAYS its commission.

## 4. Minimum exception

**One** regulated payment provider, approved by the founder, with:

- a marketplace or platform product with split settlement and merchant onboarding (KYC) done by the provider;
- AED settlement to UAE bank accounts;
- a hosted card page or hosted fields (JAYS never touches card numbers, so PCI scope stays at the lowest level);
- 3-D Secure, refunds (partial and full), dispute notifications by webhook, and settlement reports;
- Apple Pay and Google Pay through the hosted page (Apple Pay on the web needs domain verification; in the native app it needs an Apple merchant identifier, which needs an Apple Developer account).

Candidates to compare (terms **not verified** in this audit): Stripe (adapter already built; confirm UAE Connect availability for the chosen funds flow), Checkout.com, Network International (N-Genius), Tap Payments, Telr, PayTabs and Amazon Payment Services. The cheapest to integrate is Stripe, because the adapter exists.

| Question                              | Answer                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Is a mandatory subscription required? | Usually not: most providers charge per transaction. Some charge monthly marketplace or per-connected-account fees. Choose a plan with none, as decision D5 asks                                                                                                                                                                                        |
| What transaction fees would apply?    | Per successful card payment, typically a percentage plus a fixed amount, higher for international cards and currency conversion; refunds usually do not return the original fee; disputes carry a fee. **Indicative only**: UAE card pricing is usually in the 2.5% to 3.5% plus a fixed fee range. Confirm from the provider's current UAE price list |
| What merchant onboarding is required? | Each business completes the provider's KYC: trade licence, owner identity (Emirates ID or passport), bank account (IBAN) and possibly a VAT certificate. JAYS must also pass the provider's platform review, which looks at the funds flow, prohibited categories and the marketplace terms                                                            |
| What is already implemented?          | Everything in section 2, plus the inactive Stripe adapter (Connect accounts, onboarding link, hosted card page, webhooks)                                                                                                                                                                                                                              |
| What development remains?             | See section 5                                                                                                                                                                                                                                                                                                                                          |

## 5. Development remaining after a provider is approved

| Task                                                                                                         | Effort                                                         |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Ledger account and entries for processing fees; decide who bears them (PB-12)                                | 2-3 days                                                       |
| Activate and finish the provider adapter (Stripe exists; another provider means a new adapter)               | 3-5 days (Stripe) or 8-12 days (new)                           |
| Merchant onboarding status in the business portal from provider webhooks (requirements, restricted accounts) | 2 days                                                         |
| Real dispute webhooks, evidence upload (needs the scanner), payout holds while open                          | 3-5 days                                                       |
| Reconciliation against settlement reports, including fees and payout batches                                 | 3-5 days                                                       |
| Apple Pay / Google Pay through the hosted page; Apple Pay domain verification                                | 1-2 days                                                       |
| Provider test-mode end-to-end run on staging, recorded                                                       | 2-3 days                                                       |
| **Total**                                                                                                    | **about 16-25 days (Stripe) or 21-32 days (another provider)** |

## 6. Rules kept by this audit

- No account was registered, no provider was activated and no live key was used.
- `PSP_PROVIDER=mock` and `MOCK_PAYMENT_OUTCOMES=true` stay refused in production.
- No custody, escrow or manual payout system will be built.
