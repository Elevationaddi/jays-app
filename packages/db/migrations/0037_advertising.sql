-- Monetization C5b (ADR-0049 section 5, M-18): paid placements and sponsored listings.
--
-- A business on an active plan books a placement for whole weeks or months. It pays one
-- invoice (kind 'ad') up front; the money waits in deferred revenue and becomes advertising
-- revenue when the booking starts. Capacity is checked under a lock, so a slot is never
-- oversold. Every paid slot is labelled "Sponsored / إعلان"; editorial picks, ratings, reviews
-- and verification are never for sale. Reporting is daily counts per booking, no per-customer
-- tracking.

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_check CHECK (account IN (
  'psp_clearing', 'merchant_payable', 'payouts_in_transit', 'platform_commission',
  'platform_output_vat', 'unallocated_receipts', 'processing_fees', 'platform_service_fee',
  'subscription_revenue', 'deferred_revenue', 'bank_receipts', 'advertising_revenue'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_kind_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_kind_check CHECK (kind IN (
  'capture', 'late_capture', 'refund', 'late_refund', 'chargeback',
  'payout_initiated', 'payout_paid', 'payout_failed', 'processing_fee',
  'service_fee', 'service_fee_processing',
  'subscription_payment', 'subscription_release', 'subscription_refund', 'ad_release'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_source_type_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_source_type_check CHECK (
  source_type IN ('merchant_earning', 'payment', 'refund', 'dispute', 'payout',
    'billing_invoice', 'billing_release', 'billing_refund', 'ad_booking'));

ALTER TABLE billing_invoices DROP CONSTRAINT billing_invoices_kind_check;
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_kind_check
  CHECK (kind IN ('initial', 'renewal', 'upgrade', 'addon', 'ad'));
-- Ad invoices sit beside the subscription's own: one open subscription invoice at a time still.
DROP INDEX billing_invoices_one_open_idx;
CREATE UNIQUE INDEX billing_invoices_one_open_idx ON billing_invoices (subscription_id)
  WHERE status = 'open' AND kind <> 'ad';

ALTER TABLE billing_invoice_lines DROP CONSTRAINT billing_invoice_lines_kind_check;
ALTER TABLE billing_invoice_lines ADD CONSTRAINT billing_invoice_lines_kind_check
  CHECK (kind IN ('plan', 'addon', 'ad', 'upgrade_credit', 'founding_offer'));

-- The placements on sale, their product in the catalogue and how many run at once per scope.
CREATE TABLE ad_placements (
  key text PRIMARY KEY CHECK (key IN ('home_spotlight', 'featured_product', 'featured_service',
    'new_business', 'category_spotlight', 'sponsored_search', 'local_area')),
  product_key text NOT NULL UNIQUE REFERENCES billing_products (key),
  unit text NOT NULL CHECK (unit IN ('week', 'month')),
  target text NOT NULL CHECK (target IN ('business', 'product', 'service')),
  scope text NOT NULL CHECK (scope IN ('none', 'category', 'emirate')),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 50),
  max_units integer NOT NULL CHECK (max_units BETWEEN 1 AND 12),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ad_placements (key, product_key, unit, target, scope, capacity, max_units) VALUES
  ('home_spotlight', 'addon.homepage_spotlight', 'week', 'business', 'none', 4, 4),
  ('featured_product', 'addon.featured_product', 'week', 'product', 'none', 8, 4),
  ('featured_service', 'addon.featured_service', 'week', 'service', 'none', 8, 4),
  ('new_business', 'addon.new_business_spotlight', 'week', 'business', 'none', 4, 4),
  ('category_spotlight', 'addon.category_spotlight', 'month', 'business', 'category', 3, 3),
  ('sponsored_search', 'addon.sponsored_search', 'month', 'business', 'none', 10, 3),
  ('local_area', 'addon.local_area_boost', 'month', 'business', 'emirate', 5, 3);

UPDATE billing_products SET status = 'live', updated_at = now() WHERE key IN (
  'addon.homepage_spotlight', 'addon.featured_product', 'addon.featured_service',
  'addon.new_business_spotlight', 'addon.category_spotlight', 'addon.sponsored_search',
  'addon.local_area_boost');
UPDATE billing_features SET status = 'live', updated_at = now() WHERE key IN (
  'ads.homepage_spotlight', 'ads.featured_product', 'ads.featured_service',
  'ads.new_business_spotlight', 'ads.category_spotlight', 'ads.sponsored_search',
  'ads.local_area_boost');

CREATE TABLE ad_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses (id),
  subscription_id uuid NOT NULL REFERENCES business_subscriptions (id),
  placement text NOT NULL REFERENCES ad_placements (key),
  product_id uuid REFERENCES products (id),
  service_id uuid REFERENCES services (id),
  category_id uuid REFERENCES categories (id),
  emirate_code text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  units integer NOT NULL CHECK (units BETWEEN 1 AND 12),
  -- Price snapshot: per unit and in total, before VAT.
  unit_price_fils integer NOT NULL CHECK (unit_price_fils > 0),
  amount_fils integer NOT NULL CHECK (amount_fils > 0),
  invoice_id uuid NOT NULL REFERENCES billing_invoices (id),
  -- pending: invoice not paid yet (holds the slot); booked: paid; canceled: never paid.
  status text NOT NULL CHECK (status IN ('pending', 'booked', 'canceled')),
  released_at timestamptz,
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  canceled_at timestamptz,
  cancel_reason text CHECK (cancel_reason IS NULL OR length(cancel_reason) BETWEEN 3 AND 500),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'canceled') = (canceled_at IS NOT NULL)),
  CHECK ((product_id IS NOT NULL)::int + (service_id IS NOT NULL)::int <= 1)
);
CREATE INDEX ad_bookings_live_idx ON ad_bookings (placement, starts_at, ends_at)
  WHERE status <> 'canceled';
CREATE INDEX ad_bookings_business_idx ON ad_bookings (business_id, starts_at DESC);
CREATE UNIQUE INDEX ad_bookings_invoice_idx ON ad_bookings (invoice_id);
CREATE TRIGGER ad_bookings_updated_at BEFORE UPDATE ON ad_bookings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Daily counts per booking: no customer identity is stored.
CREATE TABLE ad_daily_stats (
  booking_id uuid NOT NULL REFERENCES ad_bookings (id),
  day date NOT NULL,
  impressions integer NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  PRIMARY KEY (booking_id, day)
);
