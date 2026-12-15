-- Customer service fee (ADR-0049 section 3; founder approval of 15 December 2026, decisions
-- M-03 to M-07). A business is on the legacy merchant commission or on the subscription model.
-- Subscription-model sales carry a customer-paid JOIE service fee instead of commission, never
-- both. Every business stays on legacy_commission until it is switched; production is not
-- switched until the founder approves the cutover.

-- ---------------------------------------------------------------------------------------------
-- 1. Settings, ledger accounts and kinds.
ALTER TABLE finance_settings DROP CONSTRAINT finance_settings_key_check;
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_key_check CHECK (key IN (
  'refund_approval_threshold_fils', 'payout_dispute_window_days', 'payout_minimum_fils',
  'platform_vat_registered', 'commission_vat_bps', 'payout_weekday',
  'processing_fee_bps', 'processing_fee_fixed_fils', 'processing_fee_bearer',
  'service_fee_min_fils', 'service_fee_max_fils'));

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_check CHECK (account IN (
  'psp_clearing', 'merchant_payable', 'payouts_in_transit', 'platform_commission',
  'platform_output_vat', 'unallocated_receipts', 'processing_fees', 'platform_service_fee'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_kind_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_kind_check CHECK (kind IN (
  'capture', 'late_capture', 'refund', 'late_refund', 'chargeback',
  'payout_initiated', 'payout_paid', 'payout_failed', 'processing_fee',
  'service_fee', 'service_fee_processing'));

-- ---------------------------------------------------------------------------------------------
-- 2. Fee rules: versioned and effective-dated, never edited (a change is a new row).
CREATE TABLE service_fee_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('shop', 'services')),
  plan_key text REFERENCES billing_products (key),
  business_id uuid REFERENCES businesses (id),
  category_id uuid REFERENCES categories (id),
  emirate text CHECK (emirate IS NULL OR emirate IN ('AUH', 'DXB', 'SHJ', 'AJM', 'UAQ', 'RAK', 'FUJ')),
  fee_bps integer NOT NULL CHECK (fee_bps BETWEEN 0 AND 10000),
  effective_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  created_by uuid REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A plan rule names no business, and a business rule names no plan.
  CHECK (plan_key IS NULL OR business_id IS NULL),
  -- An emirate rule stands alone at its level (M-06 precedence step 5).
  CHECK (emirate IS NULL OR (plan_key IS NULL AND business_id IS NULL AND category_id IS NULL))
);
CREATE UNIQUE INDEX service_fee_rules_scope_uniq ON service_fee_rules (
  mode, coalesce(plan_key, ''), coalesce(business_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(category_id, '00000000-0000-0000-0000-000000000000'), coalesce(emirate, ''),
  effective_at);
CREATE INDEX service_fee_rules_business_idx ON service_fee_rules (business_id)
  WHERE business_id IS NOT NULL;
CREATE TRIGGER service_fee_rules_append_only BEFORE UPDATE OR DELETE ON service_fee_rules
  FOR EACH ROW EXECUTE FUNCTION append_only();

-- The approved plan rates (brief of 5 December 2026): Retail 12% on products, Services 14% on
-- services, Complete 10% on products and 12% on services. No platform default: a business on the
-- subscription model with no matching rule pays no fee rather than an unapproved one.
INSERT INTO service_fee_rules (mode, plan_key, fee_bps, effective_at, reason) VALUES
  ('shop', 'plan.retail', 1200, '2026-12-15T00:00:00Z', 'Approved plan rate (M-02)'),
  ('services', 'plan.services', 1400, '2026-12-15T00:00:00Z', 'Approved plan rate (M-02)'),
  ('shop', 'plan.complete', 1000, '2026-12-15T00:00:00Z', 'Approved plan rate (M-02)'),
  ('services', 'plan.complete', 1200, '2026-12-15T00:00:00Z', 'Approved plan rate (M-02)');

-- ---------------------------------------------------------------------------------------------
-- 3. Each business's pricing model over time. No row means legacy_commission. The plan named
--    here picks the plan fee rules until subscriptions (phase C3) carry the plan.
CREATE TABLE business_pricing_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses (id),
  model text NOT NULL CHECK (model IN ('legacy_commission', 'subscription')),
  plan_key text REFERENCES billing_products (key),
  effective_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  created_by uuid REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, effective_at),
  CHECK ((model = 'subscription') = (plan_key IS NOT NULL))
);
CREATE TRIGGER business_pricing_models_append_only BEFORE UPDATE OR DELETE
  ON business_pricing_models FOR EACH ROW EXECUTE FUNCTION append_only();

-- ---------------------------------------------------------------------------------------------
-- 4. Snapshots. The customer pays the goods total plus the fee and any VAT on it.
ALTER TABLE quotes
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0);
ALTER TABLE quotes DROP CONSTRAINT quotes_check;
ALTER TABLE quotes ADD CONSTRAINT quotes_total_adds_up CHECK (total_fils =
  subtotal_fils + delivery_fils - discount_fils + service_fee_fils + service_fee_vat_fils);

ALTER TABLE orders
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0);
ALTER TABLE orders DROP CONSTRAINT orders_check;
ALTER TABLE orders ADD CONSTRAINT orders_total_adds_up CHECK (total_fils =
  subtotal_fils + delivery_fils - discount_fils + service_fee_fils + service_fee_vat_fils);

-- merchant_orders.total_fils stays the seller's own total: the fee is the platform's.
ALTER TABLE merchant_orders
  ADD COLUMN pricing_model text NOT NULL DEFAULT 'legacy_commission'
    CHECK (pricing_model IN ('legacy_commission', 'subscription')),
  ADD COLUMN plan_key text,
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_bps integer NOT NULL DEFAULT 0
    CHECK (service_fee_vat_bps BETWEEN 0 AND 10000),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0),
  ADD CONSTRAINT merchant_orders_fee_only_on_subscription
    CHECK (pricing_model = 'subscription' OR (service_fee_fils = 0 AND service_fee_vat_fils = 0));

ALTER TABLE order_items
  ADD COLUMN service_fee_rule_id uuid REFERENCES service_fee_rules (id),
  ADD COLUMN service_fee_bps integer NOT NULL DEFAULT 0 CHECK (service_fee_bps BETWEEN 0 AND 10000),
  ADD COLUMN service_fee_base_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_base_fils >= 0),
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0);

-- Bookings: price_fils stays the business's price; the fee is added to what the customer pays.
ALTER TABLE bookings
  ADD COLUMN pricing_model text NOT NULL DEFAULT 'legacy_commission'
    CHECK (pricing_model IN ('legacy_commission', 'subscription')),
  ADD COLUMN plan_key text,
  ADD COLUMN service_fee_rule_id uuid REFERENCES service_fee_rules (id),
  ADD COLUMN service_fee_bps integer NOT NULL DEFAULT 0 CHECK (service_fee_bps BETWEEN 0 AND 10000),
  ADD COLUMN service_fee_base_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_base_fils >= 0),
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_bps integer NOT NULL DEFAULT 0
    CHECK (service_fee_vat_bps BETWEEN 0 AND 10000),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0),
  ADD CONSTRAINT bookings_fee_only_on_subscription
    CHECK (pricing_model = 'subscription' OR (service_fee_fils = 0 AND service_fee_vat_fils = 0));

-- ---------------------------------------------------------------------------------------------
-- 5. The fee on each earning, copied at capture from the order or booking snapshot.
ALTER TABLE merchant_earnings
  ADD COLUMN pricing_model text NOT NULL DEFAULT 'legacy_commission'
    CHECK (pricing_model IN ('legacy_commission', 'subscription')),
  ADD COLUMN service_fee_base_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_base_fils >= 0),
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_bps integer NOT NULL DEFAULT 0
    CHECK (service_fee_vat_bps BETWEEN 0 AND 10000),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0),
  ADD COLUMN service_fee_refunded_fils integer NOT NULL DEFAULT 0,
  ADD COLUMN service_fee_vat_refunded_fils integer NOT NULL DEFAULT 0,
  -- The processing fee on the service fee: always borne by JOIE (ADR-0049 3.3).
  ADD COLUMN service_fee_processing_fils integer NOT NULL DEFAULT 0
    CHECK (service_fee_processing_fils >= 0),
  ADD COLUMN service_fee_detail jsonb NOT NULL DEFAULT '[]',
  ADD CONSTRAINT merchant_earnings_fee_refunds CHECK (
    service_fee_refunded_fils BETWEEN 0 AND service_fee_fils
    AND service_fee_vat_refunded_fils BETWEEN 0 AND service_fee_vat_fils),
  -- Principle 3: never commission and the customer fee on the same sale.
  ADD CONSTRAINT merchant_earnings_one_fee_model CHECK (
    (pricing_model = 'legacy_commission' AND service_fee_fils = 0 AND service_fee_vat_fils = 0)
    OR (pricing_model = 'subscription' AND commission_fils = 0 AND commission_vat_fils = 0));

-- The part of a refund that returns the service fee (included in amount_fils).
ALTER TABLE refunds
  ADD COLUMN service_fee_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0),
  ADD COLUMN service_fee_vat_fils integer NOT NULL DEFAULT 0 CHECK (service_fee_vat_fils >= 0),
  ADD CONSTRAINT refunds_fee_within_amount
    CHECK (service_fee_fils + service_fee_vat_fils <= amount_fils);

-- ---------------------------------------------------------------------------------------------
-- 6. Documents: JOIE's receipt to the customer for the fee (JSF) and its credit note (JSC).
ALTER TABLE tax_documents DROP CONSTRAINT tax_documents_kind_check;
ALTER TABLE tax_documents ADD CONSTRAINT tax_documents_kind_check CHECK (kind IN (
  'customer_invoice', 'customer_credit_note', 'commission_invoice', 'commission_credit_note',
  'service_fee_receipt', 'service_fee_credit_note'));
ALTER TABLE tax_documents DROP CONSTRAINT tax_documents_check2;
ALTER TABLE tax_documents ADD CONSTRAINT tax_documents_customer_documents CHECK (
  (kind IN ('customer_invoice', 'customer_credit_note', 'service_fee_receipt',
            'service_fee_credit_note')) = (customer_user_id IS NOT NULL));
ALTER TABLE tax_documents DROP CONSTRAINT tax_documents_check3;
ALTER TABLE tax_documents ADD CONSTRAINT tax_documents_credit_notes CHECK (
  (kind IN ('customer_credit_note', 'commission_credit_note', 'service_fee_credit_note'))
    = (credits_document_id IS NOT NULL));
