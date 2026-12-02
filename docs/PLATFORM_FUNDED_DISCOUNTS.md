# Platform-funded discounts: design, kept switched off

Status: designed, **disabled**. Today every promotion code and campaign is funded by the business (ADR-0042). The database refuses anything else (`promo_codes_platform_funding_disabled`, `campaigns_budget_disabled`, ADR-0045).

## What the founder must decide first

1. **VAT treatment** (tax adviser). Is a JAYS-funded discount a reduction of the price, so VAT is on the lower amount, or a payment by JAYS to the merchant on the customer's behalf, so VAT is on the full price? The two give different invoices and ledgers.
2. **Commission base.** Today commission is on the amount after a business-funded discount (approved default). For a platform-funded discount, the natural rule is commission on the full price, because the merchant still receives it.
3. **Budget and limits:** a total budget per campaign, a cap per customer, and who may approve it (finance and the founder).

## Design once approved

- `promo_codes.funded_by` gains `'platform'`; `campaigns.budget_fils` holds the budget. The constraints are dropped in a new migration with the founder's approval reference.
- At checkout, a platform-funded discount reduces what the customer pays. The merchant is credited the undiscounted amount: a `platform_discount` ledger line debits JAYS's promotion account.
- Budget is reserved when the order is placed and released when the order expires or is refunded, in the same transaction as the order, so it can never be overspent.
- Refunds return the discount to the budget in proportion to the refunded amount.
- Reports: discount cost per campaign, per business and per period, next to the commission earned.

Nothing in this design is active, and no screen offers it.
