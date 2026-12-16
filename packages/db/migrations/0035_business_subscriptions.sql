-- Business subscriptions, invoices and billing (ADR-0049 section 4; founder approval of
-- 15 December 2026, M-01 option B, M-08 to M-10). Money is simulated on staging: invoices are
-- paid through the simulated payment system or recorded as a manual bank transfer with a second
-- approver. Production refuses both until the founder approves the cutover.

-- ---------------------------------------------------------------------------------------------
-- 1. Settings, ledger accounts, kinds and sources.
ALTER TABLE finance_settings DROP CONSTRAINT finance_settings_key_check;
ALTER TABLE finance_settings ADD CONSTRAINT finance_settings_key_check CHECK (key IN (
  'refund_approval_threshold_fils', 'payout_dispute_window_days', 'payout_minimum_fils',
  'platform_vat_registered', 'commission_vat_bps', 'payout_weekday',
  'processing_fee_bps', 'processing_fee_fixed_fils', 'processing_fee_bearer',
  'service_fee_min_fils', 'service_fee_max_fils',
  'subscription_grace_days', 'subscription_invoice_lead_days', 'founding_offer_days',
  'annual_refund_window_days'));

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_check CHECK (account IN (
  'psp_clearing', 'merchant_payable', 'payouts_in_transit', 'platform_commission',
  'platform_output_vat', 'unallocated_receipts', 'processing_fees', 'platform_service_fee',
  'subscription_revenue', 'deferred_revenue', 'bank_receipts'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_kind_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_kind_check CHECK (kind IN (
  'capture', 'late_capture', 'refund', 'late_refund', 'chargeback',
  'payout_initiated', 'payout_paid', 'payout_failed', 'processing_fee',
  'service_fee', 'service_fee_processing',
  'subscription_payment', 'subscription_release', 'subscription_refund'));

ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_source_type_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_source_type_check CHECK (
  source_type IN ('merchant_earning', 'payment', 'refund', 'dispute', 'payout',
    'billing_invoice', 'billing_release', 'billing_refund'));

-- ---------------------------------------------------------------------------------------------
-- 2. Subscriptions. One open subscription per business; ended ones stay as history.
CREATE TABLE business_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses (id),
  plan_key text NOT NULL REFERENCES billing_products (key),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'active', 'past_due', 'suspended', 'canceled', 'expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  -- What was paid for the current period before VAT: the base of upgrade credit and refunds.
  period_paid_fils integer NOT NULL DEFAULT 0 CHECK (period_paid_fils >= 0),
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  -- A downgrade or interval change waiting for the period end (M-08).
  next_plan_key text REFERENCES billing_products (key),
  next_interval text CHECK (next_interval IN ('month', 'year')),
  -- Past due since (start of grace) and the time grace ends.
  past_due_since timestamptz,
  grace_ends_at timestamptz,
  founding_offer boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((next_plan_key IS NULL) = (next_interval IS NULL)),
  CHECK ((current_period_start IS NULL) = (current_period_end IS NULL)),
  CHECK (current_period_end IS NULL OR current_period_end > current_period_start),
  CHECK (status = 'pending' OR status = 'expired' OR current_period_start IS NOT NULL),
  CHECK ((status = 'past_due' OR status = 'suspended') = (past_due_since IS NOT NULL)),
  CHECK ((status IN ('canceled', 'expired')) = (ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX business_subscriptions_open_idx ON business_subscriptions (business_id)
  WHERE status NOT IN ('canceled', 'expired');
CREATE INDEX business_subscriptions_period_end_idx ON business_subscriptions (current_period_end)
  WHERE status IN ('active', 'past_due', 'suspended');
CREATE TRIGGER business_subscriptions_updated_at BEFORE UPDATE ON business_subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- 3. Invoices from JOIE to the business (JSI-YYYY-NNNNNN). Drafts for tax purposes until the
-- tax rules are approved; amounts before VAT, with VAT added once the platform is registered.
CREATE TABLE billing_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES businesses (id),
  subscription_id uuid NOT NULL REFERENCES business_subscriptions (id),
  kind text NOT NULL CHECK (kind IN ('initial', 'renewal', 'upgrade')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'void')),
  plan_key text NOT NULL REFERENCES billing_products (key),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  -- The price version charged, so later price changes never alter the invoice.
  price_id uuid REFERENCES billing_prices (id),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  subtotal_fils integer NOT NULL CHECK (subtotal_fils >= 0),
  credit_fils integer NOT NULL DEFAULT 0 CHECK (credit_fils >= 0),
  net_fils integer NOT NULL CHECK (net_fils >= 0),
  vat_bps integer NOT NULL DEFAULT 0 CHECK (vat_bps BETWEEN 0 AND 10000),
  vat_fils integer NOT NULL DEFAULT 0 CHECK (vat_fils >= 0),
  total_fils integer NOT NULL CHECK (total_fils >= 0),
  refunded_fils integer NOT NULL DEFAULT 0 CHECK (refunded_fils >= 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  draft boolean NOT NULL DEFAULT true,
  due_at timestamptz NOT NULL,
  issued_at timestamptz NOT NULL,
  paid_at timestamptz,
  paid_via text CHECK (paid_via IN ('simulated', 'bank_transfer', 'none')),
  voided_at timestamptz,
  void_reason text CHECK (void_reason IS NULL OR length(void_reason) BETWEEN 3 AND 500),
  -- The simulated payment system's intent, when the business pays online.
  provider text,
  provider_intent_id text,
  -- Annual prepayments: how much of the net has been released from deferred revenue.
  released_fils integer NOT NULL DEFAULT 0 CHECK (released_fils >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end > period_start),
  CHECK (credit_fils <= subtotal_fils),
  CHECK (net_fils = subtotal_fils - credit_fils),
  CHECK (total_fils = net_fils + vat_fils),
  CHECK (refunded_fils <= total_fils),
  CHECK (released_fils <= net_fils),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
  CHECK ((status = 'paid') = (paid_via IS NOT NULL)),
  CHECK ((status = 'void') = (voided_at IS NOT NULL)),
  CHECK ((provider IS NULL) = (provider_intent_id IS NULL))
);
CREATE UNIQUE INDEX billing_invoices_intent_idx ON billing_invoices (provider, provider_intent_id)
  WHERE provider_intent_id IS NOT NULL;
CREATE INDEX billing_invoices_business_idx ON billing_invoices (business_id, issued_at DESC);
CREATE INDEX billing_invoices_open_idx ON billing_invoices (due_at) WHERE status = 'open';
-- One open invoice per subscription at a time.
CREATE UNIQUE INDEX billing_invoices_one_open_idx ON billing_invoices (subscription_id)
  WHERE status = 'open';
CREATE TRIGGER billing_invoices_updated_at BEFORE UPDATE ON billing_invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE billing_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES billing_invoices (id),
  line_no integer NOT NULL CHECK (line_no > 0),
  kind text NOT NULL CHECK (kind IN ('plan', 'upgrade_credit', 'founding_offer')),
  product_key text REFERENCES billing_products (key),
  description_en text NOT NULL CHECK (length(description_en) BETWEEN 2 AND 300),
  description_ar text NOT NULL CHECK (length(description_ar) BETWEEN 2 AND 300),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  -- Signed: credits and offers are negative.
  amount_fils integer NOT NULL,
  UNIQUE (invoice_id, line_no)
);
CREATE TRIGGER billing_invoice_lines_append_only BEFORE UPDATE OR DELETE ON billing_invoice_lines
  FOR EACH ROW EXECUTE FUNCTION append_only();

-- ---------------------------------------------------------------------------------------------
-- 4. Manual bank transfers (M-01 option B): finance records the transfer, a second admin
-- approves it, and only then is the invoice paid.
CREATE TABLE billing_bank_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES billing_invoices (id),
  amount_fils integer NOT NULL CHECK (amount_fils > 0),
  bank_reference text NOT NULL CHECK (length(btrim(bank_reference)) BETWEEN 3 AND 100),
  received_on date NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN (
    'pending_approval', 'approved', 'rejected')),
  recorded_by uuid NOT NULL REFERENCES admin_accounts (id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES admin_accounts (id),
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  CHECK ((status = 'pending_approval') = (decided_at IS NULL)),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
  CHECK (decided_by IS NULL OR decided_by <> recorded_by)
);
CREATE UNIQUE INDEX billing_bank_transfers_reference_idx ON billing_bank_transfers (bank_reference)
  WHERE status <> 'rejected';
CREATE UNIQUE INDEX billing_bank_transfers_pending_idx ON billing_bank_transfers (invoice_id)
  WHERE status = 'pending_approval';

-- ---------------------------------------------------------------------------------------------
-- 5. Refunds of annual plans canceled inside the refund window (M-08). Paid back through the
-- simulated payment system, or by bank transfer that finance confirms.
CREATE TABLE billing_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  invoice_id uuid NOT NULL REFERENCES billing_invoices (id),
  business_id uuid NOT NULL REFERENCES businesses (id),
  net_fils integer NOT NULL CHECK (net_fils >= 0),
  vat_fils integer NOT NULL DEFAULT 0 CHECK (vat_fils >= 0),
  amount_fils integer NOT NULL CHECK (amount_fils > 0),
  method text NOT NULL CHECK (method IN ('simulated', 'bank_transfer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  provider_ref text,
  bank_reference text CHECK (bank_reference IS NULL OR length(btrim(bank_reference)) BETWEEN 3 AND 100),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  settled_by uuid REFERENCES admin_accounts (id),
  CHECK (amount_fils = net_fils + vat_fils),
  CHECK ((status = 'pending') = (settled_at IS NULL))
);
CREATE UNIQUE INDEX billing_refunds_provider_ref_idx ON billing_refunds (provider_ref)
  WHERE provider_ref IS NOT NULL;

-- ---------------------------------------------------------------------------------------------
-- 6. Every subscription change, append-only: who, why, and the invoice or payment reference.
CREATE TABLE subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES business_subscriptions (id),
  business_id uuid NOT NULL REFERENCES businesses (id),
  kind text NOT NULL CHECK (kind IN (
    'checkout_started', 'activated', 'renewal_invoiced', 'renewed', 'payment_failed',
    'past_due', 'suspended', 'reactivated', 'upgrade_started', 'upgraded',
    'change_scheduled', 'change_canceled', 'changed', 'cancel_scheduled', 'cancel_reverted',
    'canceled', 'expired', 'refunded', 'invoice_voided')),
  from_status text,
  to_status text,
  plan_key text REFERENCES billing_products (key),
  billing_interval text CHECK (billing_interval IN ('month', 'year')),
  invoice_id uuid REFERENCES billing_invoices (id),
  actor_type text NOT NULL CHECK (actor_type IN ('business_user', 'admin', 'system', 'provider')),
  actor_id uuid,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscription_events_subscription_idx ON subscription_events (subscription_id, occurred_at);
CREATE INDEX subscription_events_business_idx ON subscription_events (business_id, occurred_at DESC);
CREATE TRIGGER subscription_events_append_only BEFORE UPDATE OR DELETE ON subscription_events
  FOR EACH ROW EXECUTE FUNCTION append_only();

-- Notices sent once each: renewal reminders and grace notices, keyed by period or grace day.
CREATE TABLE subscription_notices (
  subscription_id uuid NOT NULL REFERENCES business_subscriptions (id),
  notice_key text NOT NULL CHECK (length(notice_key) BETWEEN 3 AND 100),
  sent_at timestamptz NOT NULL,
  PRIMARY KEY (subscription_id, notice_key)
);

-- ---------------------------------------------------------------------------------------------
-- 7. In-app notices to the business (owner and finance members), English and Arabic.
INSERT INTO notification_templates (event_type, locale, version, title, body) VALUES
  ('subscription.activated', 'en', 1, 'Your {plan} plan is active',
   'Your {plan} plan is active until {when}. Invoice {invoice}.'),
  ('subscription.activated', 'ar', 1, 'خطة {plan} مفعّلة',
   'خطة {plan} مفعّلة حتى {when}. الفاتورة {invoice}.'),
  ('subscription.invoice_issued', 'en', 1, 'Invoice {invoice} for {amount}',
   'Your {plan} plan renews on {when}. Pay invoice {invoice} ({amount}) before then to keep everything running.'),
  ('subscription.invoice_issued', 'ar', 1, 'الفاتورة {invoice} بقيمة {amount}',
   'تتجدد خطة {plan} في {when}. ادفع الفاتورة {invoice} ({amount}) قبل ذلك ليستمر كل شيء دون انقطاع.'),
  ('subscription.renewal_reminder', 'en', 1, 'Your plan renews {when}',
   'Invoice {invoice} ({amount}) for your {plan} plan is still open. It is due {when}.'),
  ('subscription.renewal_reminder', 'ar', 1, 'تتجدد خطتك {when}',
   'الفاتورة {invoice} ({amount}) لخطة {plan} لا تزال مفتوحة. موعد استحقاقها {when}.'),
  ('subscription.payment_failed', 'en', 1, 'Payment for invoice {invoice} failed',
   'The payment for invoice {invoice} ({amount}) did not go through. You can try again from Plan and billing.'),
  ('subscription.payment_failed', 'ar', 1, 'تعذّر دفع الفاتورة {invoice}',
   'لم يكتمل دفع الفاتورة {invoice} ({amount}). يمكنك المحاولة مرة أخرى من صفحة الخطة والفوترة.'),
  ('subscription.grace_notice', 'en', 1, 'Invoice {invoice} is overdue',
   'Your {plan} plan is past due. Everything keeps working until {when}; after that new orders and bookings pause until invoice {invoice} ({amount}) is paid.'),
  ('subscription.grace_notice', 'ar', 1, 'الفاتورة {invoice} متأخرة',
   'خطة {plan} متأخرة السداد. يستمر كل شيء في العمل حتى {when}، وبعد ذلك تتوقف الطلبات والحجوزات الجديدة حتى تُدفع الفاتورة {invoice} ({amount}).'),
  ('subscription.suspended', 'en', 1, 'New orders and bookings are paused',
   'Invoice {invoice} ({amount}) is unpaid, so new orders and bookings are paused. Existing orders, bookings, refunds and payouts continue. Pay the invoice to resume.'),
  ('subscription.suspended', 'ar', 1, 'تم إيقاف الطلبات والحجوزات الجديدة مؤقتاً',
   'الفاتورة {invoice} ({amount}) غير مدفوعة، لذلك أُوقفت الطلبات والحجوزات الجديدة مؤقتاً. تستمر الطلبات والحجوزات والمبالغ المستردة والمدفوعات الحالية. ادفع الفاتورة للاستئناف.'),
  ('subscription.reactivated', 'en', 1, 'Your {plan} plan is active again',
   'Thank you. Invoice {invoice} is paid and your {plan} plan is active until {when}.'),
  ('subscription.reactivated', 'ar', 1, 'خطة {plan} مفعّلة مجدداً',
   'شكراً لك. تم دفع الفاتورة {invoice} وخطة {plan} مفعّلة حتى {when}.'),
  ('subscription.plan_changed', 'en', 1, 'Your plan is now {plan}',
   'Your plan changed to {plan}. The current period ends {when}.'),
  ('subscription.plan_changed', 'ar', 1, 'خطتك الآن {plan}',
   'تم تغيير خطتك إلى {plan}. تنتهي الفترة الحالية في {when}.'),
  ('subscription.ended', 'en', 1, 'Your {plan} plan has ended',
   'Your {plan} plan ended on {when}. You can choose a plan again at any time from Plan and billing.'),
  ('subscription.ended', 'ar', 1, 'انتهت خطة {plan}',
   'انتهت خطة {plan} في {when}. يمكنك اختيار خطة مرة أخرى في أي وقت من صفحة الخطة والفوترة.')
ON CONFLICT DO NOTHING;
