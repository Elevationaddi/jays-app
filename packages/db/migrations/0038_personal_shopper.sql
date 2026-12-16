-- Monetization E (ADR-0049 section 7; decisions M-13, M-14 and the shopper and florist rows of
-- section F): personal shopper and luxury gifting, built behind two feature switches that are
-- OFF by default and cannot be switched on in production until the founder authorizes launch.
--
-- A personal shopper is an existing business with an approved shopper profile and a Personal
-- Shopper subscription (checked on every shopper action). A florist is an existing business
-- with the approved gift partner capability. Customers post a request, approved shoppers in
-- that emirate quote, the customer accepts one quote. Paying for an accepted quote needs the
-- money flow of M-13 (a regulated provider's marketplace product and a lawyer's confirmation),
-- so it is not built: no wallet, escrow or stored value exists.

ALTER TABLE platform_settings DROP CONSTRAINT platform_settings_key_check;
ALTER TABLE platform_settings ADD CONSTRAINT platform_settings_key_check CHECK (key IN (
  'maintenance_mode', 'user_registration', 'business_registration', 'new_orders',
  'new_bookings', 'home_services', 'promo_codes', 'reviews',
  'personal_shopper', 'luxury_gifting'));

-- Approved rates as dated settings, never constants in code: 6% customer fee on goods and
-- labour, 10% commission on arrangements, AED 3,000 goods limit per request at launch (M-14),
-- commission on shopper labour configurable and off.
ALTER TABLE finance_settings DROP CONSTRAINT finance_settings_key_check;
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_key_check CHECK (key IN (
  'refund_approval_threshold_fils', 'payout_dispute_window_days', 'payout_minimum_fils',
  'platform_vat_registered', 'commission_vat_bps', 'payout_weekday',
  'processing_fee_bps', 'processing_fee_fixed_fils', 'processing_fee_bearer',
  'service_fee_min_fils', 'service_fee_max_fils',
  'subscription_grace_days', 'subscription_invoice_lead_days', 'founding_offer_days',
  'annual_refund_window_days',
  'shopper_service_fee_bps', 'shopper_goods_limit_fils', 'gift_arrangement_commission_bps',
  'shopper_labour_commission_bps'));

CREATE TABLE shopper_profiles (
  business_id uuid PRIMARY KEY REFERENCES businesses (id),
  emirates text[] NOT NULL CHECK (cardinality(emirates) BETWEEN 1 AND 7),
  specialties text[] NOT NULL DEFAULT '{}' CHECK (cardinality(specialties) <= 10),
  bio jsonb NOT NULL CHECK (jsonb_typeof(bio) = 'object'),
  status text NOT NULL CHECK (status IN ('submitted', 'approved', 'rejected', 'suspended')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES admin_accounts (id),
  review_reason text CHECK (review_reason IS NULL OR length(review_reason) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER shopper_profiles_updated_at BEFORE UPDATE ON shopper_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE gift_partners (
  business_id uuid PRIMARY KEY REFERENCES businesses (id),
  note jsonb NOT NULL CHECK (jsonb_typeof(note) = 'object'),
  status text NOT NULL CHECK (status IN ('submitted', 'approved', 'rejected', 'suspended')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES admin_accounts (id),
  review_reason text CHECK (review_reason IS NULL OR length(review_reason) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER gift_partners_updated_at BEFORE UPDATE ON gift_partners
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE shopping_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('shopping', 'gift')),
  emirate_code text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  details text NOT NULL CHECK (length(details) BETWEEN 10 AND 2000),
  budget_fils integer NOT NULL CHECK (budget_fils > 0),
  needed_by date,
  gift_message text CHECK (gift_message IS NULL OR length(gift_message) <= 300),
  -- open: shoppers can quote; accepted: one quote chosen, waiting for the payment flow (M-13).
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'canceled', 'expired')),
  accepted_quote_id uuid,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  canceled_at timestamptz,
  CHECK (kind = 'gift' OR gift_message IS NULL),
  CHECK ((status = 'accepted') = (accepted_quote_id IS NOT NULL))
);
CREATE INDEX shopping_requests_open_idx ON shopping_requests (emirate_code, created_at DESC)
  WHERE status = 'open';
CREATE INDEX shopping_requests_user_idx ON shopping_requests (user_id, created_at DESC);
CREATE TRIGGER shopping_requests_updated_at BEFORE UPDATE ON shopping_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Every amount and rate is snapshotted on the quote. Amounts are VAT-inclusive AED fils as the
-- customer would pay them; no VAT is added by JOIE until it is registered (M-05).
CREATE TABLE shopping_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES shopping_requests (id),
  shopper_business_id uuid NOT NULL REFERENCES businesses (id),
  florist_business_id uuid REFERENCES businesses (id),
  goods_fils integer NOT NULL CHECK (goods_fils > 0),
  labour_fils integer NOT NULL CHECK (labour_fils >= 0),
  arrangement_fils integer NOT NULL DEFAULT 0 CHECK (arrangement_fils >= 0),
  delivery_fils integer NOT NULL DEFAULT 0 CHECK (delivery_fils >= 0),
  fee_bps integer NOT NULL CHECK (fee_bps BETWEEN 0 AND 10000),
  fee_fils integer NOT NULL CHECK (fee_fils >= 0),
  arrangement_commission_bps integer NOT NULL CHECK (arrangement_commission_bps BETWEEN 0 AND 10000),
  arrangement_commission_fils integer NOT NULL CHECK (arrangement_commission_fils >= 0),
  labour_commission_bps integer NOT NULL CHECK (labour_commission_bps BETWEEN 0 AND 10000),
  labour_commission_fils integer NOT NULL CHECK (labour_commission_fils >= 0),
  total_fils integer NOT NULL CHECK (total_fils > 0),
  note text CHECK (note IS NULL OR length(note) <= 1000),
  valid_until timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'accepted', 'declined', 'withdrawn', 'expired')),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total_fils = goods_fils + labour_fils + arrangement_fils + delivery_fils + fee_fils),
  CHECK ((florist_business_id IS NULL) = (arrangement_fils = 0)),
  CHECK (florist_business_id IS NULL OR florist_business_id <> shopper_business_id)
);
CREATE UNIQUE INDEX shopping_quotes_one_live_idx ON shopping_quotes (request_id, shopper_business_id)
  WHERE status = 'submitted';
CREATE INDEX shopping_quotes_shopper_idx ON shopping_quotes (shopper_business_id, created_at DESC);
CREATE TRIGGER shopping_quotes_updated_at BEFORE UPDATE ON shopping_quotes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE shopping_requests ADD CONSTRAINT shopping_requests_accepted_quote_fk
  FOREIGN KEY (accepted_quote_id) REFERENCES shopping_quotes (id);

-- The request's history: who did what, when. Never edited.
CREATE TABLE shopping_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES shopping_requests (id),
  kind text NOT NULL CHECK (kind IN ('requested', 'quoted', 'quote_withdrawn', 'quote_declined',
    'accepted', 'canceled', 'expired')),
  actor_type text NOT NULL CHECK (actor_type IN ('customer', 'business_user', 'admin', 'system')),
  actor_id uuid,
  quote_id uuid REFERENCES shopping_quotes (id),
  note text CHECK (note IS NULL OR length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shopping_events_request_idx ON shopping_events (request_id, created_at);
CREATE TRIGGER shopping_events_append_only BEFORE UPDATE OR DELETE ON shopping_events
  FOR EACH ROW EXECUTE FUNCTION append_only();
