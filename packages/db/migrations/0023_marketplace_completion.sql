-- Phase 16 (ADR-0042): the functionality the founder approved on 29 November 2026.
-- Saved venues, seller-funded promotion codes for products and services, platform campaigns,
-- business client notes and settings, and admin customer restrictions.

-- Saved salons and venues (the product wishlist covers products only).
CREATE TABLE saved_venues (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES businesses (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, business_id)
);
CREATE INDEX saved_venues_user_recent_idx ON saved_venues (user_id, created_at DESC);

-- Platform campaigns (admin). A campaign is a dated, bilingual promotion shown to customers; the
-- discounts in it are the promotion codes businesses attach to it. Platform-funded discounts are
-- not supported: they need a ledger and VAT treatment that the tax adviser has not approved.
CREATE TABLE campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title jsonb NOT NULL CHECK (jsonb_typeof(title) = 'object'),
  subtitle jsonb NOT NULL CHECK (jsonb_typeof(subtitle) = 'object'),
  mode text NOT NULL CHECK (mode IN ('shop', 'services', 'both')),
  emirate_codes text[] NOT NULL DEFAULT '{}',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  created_by uuid NOT NULL REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX campaigns_live_idx ON campaigns (starts_at, ends_at) WHERE status = 'active';

-- Seller-funded promotion codes. The discount comes out of the business's own price, so the
-- existing ledger handles it: commission is charged on what the customer actually pays.
CREATE TABLE promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses (id),
  code text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'),
  applies_to text NOT NULL CHECK (applies_to IN ('products', 'services', 'both')),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  -- percent: whole percent 1..90; fixed: fils.
  discount_value integer NOT NULL CHECK (discount_value > 0),
  max_discount_fils integer CHECK (max_discount_fils IS NULL OR max_discount_fils > 0),
  min_subtotal_fils integer NOT NULL DEFAULT 0 CHECK (min_subtotal_fils >= 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_customer_limit integer NOT NULL DEFAULT 1 CHECK (per_customer_limit > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
  campaign_id uuid REFERENCES campaigns (id),
  -- Set when an administrator pauses a code (moderation); the business cannot resume it.
  admin_paused_reason text,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (discount_type <> 'percent' OR discount_value <= 90)
);
-- One live code text per business; the same text may exist at two businesses.
CREATE UNIQUE INDEX promo_codes_business_code_idx ON promo_codes (business_id, code)
  WHERE status <> 'ended';
CREATE INDEX promo_codes_code_idx ON promo_codes (code) WHERE status = 'active';
CREATE INDEX promo_codes_campaign_idx ON promo_codes (campaign_id) WHERE campaign_id IS NOT NULL;

-- Every use of a code, written with the order or booking hold in the same transaction (the code
-- row is locked first, so limits hold under concurrency). A use stops counting as soon as its
-- order fails or expires or its booking expires or is cancelled: usage is derived from those
-- statuses, so it can never drift out of step with them.
CREATE TABLE promo_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_code_id uuid NOT NULL REFERENCES promo_codes (id),
  user_id uuid NOT NULL REFERENCES users (id),
  merchant_order_id uuid REFERENCES merchant_orders (id),
  booking_id uuid REFERENCES bookings (id),
  discount_fils integer NOT NULL CHECK (discount_fils > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((merchant_order_id IS NULL) <> (booking_id IS NULL))
);
CREATE UNIQUE INDEX promo_redemptions_order_idx ON promo_redemptions (merchant_order_id)
  WHERE merchant_order_id IS NOT NULL;
CREATE UNIQUE INDEX promo_redemptions_booking_idx ON promo_redemptions (booking_id)
  WHERE booking_id IS NOT NULL;
CREATE INDEX promo_redemptions_code_idx ON promo_redemptions (promo_code_id, user_id);

-- What a booking's promotion took off the service price (price_fils is already net of it).
ALTER TABLE bookings ADD COLUMN discount_fils integer NOT NULL DEFAULT 0
  CHECK (discount_fils >= 0);

-- Business client management: private notes and tags a business keeps about its own customers.
-- The client list itself is derived from orders and bookings with that business.
CREATE TABLE business_client_notes (
  business_id uuid NOT NULL REFERENCES businesses (id),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);

-- Business settings: in-app notification choices, the support contact shown to customers and
-- the low-stock threshold.
CREATE TABLE business_settings (
  business_id uuid PRIMARY KEY REFERENCES businesses (id),
  notify_new_order boolean NOT NULL DEFAULT true,
  notify_new_booking boolean NOT NULL DEFAULT true,
  notify_cancellation boolean NOT NULL DEFAULT true,
  notify_review boolean NOT NULL DEFAULT true,
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold BETWEEN 0 AND 1000),
  support_email text CHECK (support_email IS NULL OR char_length(support_email) <= 254),
  support_phone text CHECK (support_phone IS NULL OR support_phone ~ '^\+?[0-9 ]{7,20}$'),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Admin customer management: why and when an account was restricted.
ALTER TABLE users ADD COLUMN restricted_reason text;
ALTER TABLE users ADD COLUMN restricted_at timestamptz;

CREATE TRIGGER campaigns_updated_at BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER promo_codes_updated_at BEFORE UPDATE ON promo_codes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER business_client_notes_updated_at BEFORE UPDATE ON business_client_notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER business_settings_updated_at BEFORE UPDATE ON business_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
