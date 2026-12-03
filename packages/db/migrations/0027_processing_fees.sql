-- Payment processing fees in the ledger (founder decision A7, 3 December 2026; ADR-0046).
-- The provider keeps its fee out of each captured payment. JAYS or the merchant bears it, set by
-- the processing_fee_bearer finance setting (0 = JAYS, 1 = merchant). The final commercial
-- allocation is pending founder approval; with no schedule configured the fee is zero.

ALTER TABLE finance_settings DROP CONSTRAINT finance_settings_key_check;
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_key_check CHECK (key IN (
  'refund_approval_threshold_fils', 'payout_dispute_window_days', 'payout_minimum_fils',
  'platform_vat_registered', 'commission_vat_bps', 'payout_weekday',
  'processing_fee_bps', 'processing_fee_fixed_fils', 'processing_fee_bearer'));

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_check CHECK (account IN (
  'psp_clearing', 'merchant_payable', 'payouts_in_transit', 'platform_commission',
  'platform_output_vat', 'unallocated_receipts', 'processing_fees'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_kind_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_kind_check CHECK (kind IN (
  'capture', 'late_capture', 'refund', 'late_refund', 'chargeback',
  'payout_initiated', 'payout_paid', 'payout_failed', 'processing_fee'));

-- The fee share copied onto each earning at capture, like commission (later schedule changes
-- never touch it). It is not returned when the payment is refunded.
ALTER TABLE merchant_earnings
  ADD COLUMN processing_fee_fils integer NOT NULL DEFAULT 0 CHECK (processing_fee_fils >= 0),
  ADD COLUMN processing_fee_bearer text NOT NULL DEFAULT 'platform'
    CHECK (processing_fee_bearer IN ('platform', 'merchant')),
  ADD COLUMN merchant_fee_fils integer GENERATED ALWAYS AS (
    CASE WHEN processing_fee_bearer = 'merchant' THEN processing_fee_fils ELSE 0 END) STORED;
