# ADR-0046: Processing-fee ledger, two-step sign-in for business users, invitation links

- Status: Accepted (fee allocation pending founder approval)
- Date: 2026-12-03
- Decision makers: founder (A7, 3 December 2026), engineering
- Related: ADR-0007 (D2 commission), ADR-0015 (ledger), ADR-0041 (five platforms), ADR-0043 (account security), audit items P0-7, P1-5, P2-7

## Context

The 30 November market readiness audit listed three gaps that need no external provider:

1. **P0-7.** Payment providers keep a processing fee out of every captured payment. The ledger had no place for it, so merchant earnings and platform revenue would be wrong as soon as a real provider is used. The founder (A7) asked for a fee ledger with a configurable bearer (JAYS or the merchant), tested both ways with simulated payments. The final commercial choice stays pending.
2. **P2-7.** Business owners control payouts, but their accounts had a password only.
3. **P1-5.** Team invitations required the invitee to have a verified account already.

## Decision

### Processing fees (A7)

- Three versioned finance settings: `processing_fee_bps`, `processing_fee_fixed_fils`, and `processing_fee_bearer` (0 = JAYS, 1 = merchant). All default to 0, so no fee applies until finance sets a schedule. The schedule for a payment is the one in force at capture.
- One payment's fee is `bps` of the payment amount (rounded half-up) plus the fixed part, capped at the amount. It is split across the payment's earnings (one per business in a multi-business order) in proportion to their gross, using the largest-remainder method, so the shares always add up to the fee.
- Each earning stores its share and the bearer (`processing_fee_fils`, `processing_fee_bearer`, generated `merchant_fee_fils`). Like commission, later schedule changes never touch it.
- The ledger posts a separate `processing_fee` transaction per earning. When the merchant bears it: Dr `merchant_payable`, Cr `psp_clearing`. When JAYS bears it: Dr `processing_fees` (a new expense account), Cr `psp_clearing`. `psp_clearing` therefore tracks what the provider actually settles.
- Merchant net (`netOf`), payout amounts, the business summary (`processingFeesFils`), statements and booking amounts subtract the merchant-borne share. The admin overview shows fees by bearer.
- Fees are not returned on refunds. This matches common provider practice, and the final position belongs in the provider agreement. A fully refunded order whose fee the merchant bears leaves a small negative net, which later payouts net off.
- The simulated provider charges exactly the configured schedule. A real provider's settlement report will be reconciled against these postings when one is approved.

### Two-step sign-in for customers and business users

- Optional TOTP (RFC 6238), the same implementation as admin MFA. The secret is sealed with `MFA_ENCRYPTION_KEY` (AES-256-GCM). Set-up stores a pending secret, which becomes active only after the first correct code.
- Sign-in asks for the code only after the password matched (`401 TWO_FACTOR_REQUIRED`, then `INVALID_TWO_FACTOR_CODE`). It never hints whether an account exists or has 2FA. Each time step works once. Code attempts count towards the existing five-per-15-minutes sign-in limit.
- Turning it off needs the password and a current code. Every change sends an in-app security notice and is audited.
- Lost phone: support (`customers.manage`) can reset it after checking the person's identity. The reset needs a reason, signs the person out everywhere, notifies them and is audited.
- It is recommended for owners but not enforced. Enforcing it for finance actions can follow once owners have used it in the pilot.

### Invitation links

- An owner or manager creates a link for one email or phone with permissions. The same grant rules apply as for direct invites: only owners can grant owner, manager or finance.
- The link is `BUSINESS_WEB_URL/join#<token>`, a 256-bit random token. Only its SHA-256 is stored. The token sits after `#`, so it never reaches server or proxy logs. The page posts it in a request body.
- It is bound to the contact: accepting requires the signed-in account's **verified** email or phone to equal the invited one, so a forwarded or leaked link is useless. One use, seven days, revocable, audited.
- It is not emailed, because no email provider is approved (A5). The inviter copies it once from the screen. Once a provider is approved, the same link can be emailed.

## Consequences

- Migrations 0027 to 0029. New API routes: `/me/two-factor*`, `/admin/customers/:id/two-factor/reset`, `/businesses/:id/invitations*`, `/invitations/preview`, `/invitations/accept`. Login accepts an optional `totpCode`.
- Finance tests set the fee schedule on a clock ten years ahead, so parallel test files never see it.
- Open founder decision: who bears processing fees commercially, and whether fees on refunded payments are passed on.
