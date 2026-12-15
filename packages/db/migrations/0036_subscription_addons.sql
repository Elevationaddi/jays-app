-- Monetization C5 (ADR-0049 section 2 and 4): add-ons on a business subscription.
--
-- An add-on is bought for the rest of the current monthly period (pro rata, its own invoice) and
-- then renews with the plan on the renewal invoice. Quantity add-ons (extra team accounts and
-- branches) add up. Fewer units or removal take effect at the period end (M-08). Only add-ons
-- whose features are implemented are on sale: today the extra team account and extra branch.

UPDATE billing_products SET status = 'live', updated_at = now()
  WHERE key IN ('addon.additional_branch', 'addon.additional_staff');

CREATE TABLE subscription_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES business_subscriptions (id),
  business_id uuid NOT NULL REFERENCES businesses (id),
  product_key text NOT NULL REFERENCES billing_products (key),
  status text NOT NULL CHECK (status IN ('active', 'ended')),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  -- What renews at the period end: null keeps the quantity, 0 removes the add-on.
  next_quantity integer CHECK (next_quantity IS NULL OR next_quantity BETWEEN 0 AND 100),
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'ended') = (ended_at IS NOT NULL))
);
-- One running item per product: buying more units raises its quantity.
CREATE UNIQUE INDEX subscription_items_one_active_idx ON subscription_items (subscription_id, product_key)
  WHERE status = 'active';
CREATE INDEX subscription_items_business_idx ON subscription_items (business_id);
CREATE TRIGGER subscription_items_updated_at BEFORE UPDATE ON subscription_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE billing_invoices DROP CONSTRAINT billing_invoices_kind_check;
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_kind_check
  CHECK (kind IN ('initial', 'renewal', 'upgrade', 'addon'));

ALTER TABLE billing_invoice_lines DROP CONSTRAINT billing_invoice_lines_kind_check;
ALTER TABLE billing_invoice_lines ADD CONSTRAINT billing_invoice_lines_kind_check
  CHECK (kind IN ('plan', 'addon', 'upgrade_credit', 'founding_offer'));

ALTER TABLE subscription_events DROP CONSTRAINT subscription_events_kind_check;
ALTER TABLE subscription_events ADD CONSTRAINT subscription_events_kind_check CHECK (kind IN (
  'checkout_started', 'activated', 'renewal_invoiced', 'renewed', 'payment_failed',
  'past_due', 'suspended', 'reactivated', 'upgrade_started', 'upgraded',
  'change_scheduled', 'change_canceled', 'changed', 'cancel_scheduled', 'cancel_reverted',
  'canceled', 'expired', 'refunded', 'invoice_voided',
  'addon_invoiced', 'addon_added', 'addon_change_scheduled', 'addon_change_canceled',
  'addon_changed', 'addon_removed'));
ALTER TABLE subscription_events ADD COLUMN product_key text REFERENCES billing_products (key);
ALTER TABLE subscription_events ADD COLUMN quantity integer
  CHECK (quantity IS NULL OR quantity BETWEEN 0 AND 100);
