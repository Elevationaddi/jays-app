-- Phase 18 (ADR-0045): the founder's brief "Final Market Readiness and Functionality Completion"
-- of 30 November 2026. Commission change notices for every rule scope, central platform settings
-- (maintenance mode and feature switches), low-stock alerts, a security incident register, risk
-- flags, platform health warnings, client error reports, and the disabled data structure for
-- platform-funded discounts.

-- ---------------------------------------------------------------------------------------------
-- Commission change notices. One row per affected business for each new fee rule, at any scope
-- (platform, category or business). Rates are snapshots: earnings keep the rate in force at
-- capture, so a notice never changes a past transaction.
CREATE TABLE commission_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_rule_id uuid NOT NULL REFERENCES fee_rules (id),
  business_id uuid NOT NULL REFERENCES businesses (id),
  mode text NOT NULL CHECK (mode IN ('shop', 'services')),
  scope text NOT NULL CHECK (scope IN ('platform', 'category', 'business')),
  category_id uuid REFERENCES categories (id),
  previous_bps integer CHECK (previous_bps IS NULL OR previous_bps BETWEEN 0 AND 10000),
  new_bps integer NOT NULL CHECK (new_bps BETWEEN 0 AND 10000),
  effective_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fee_rule_id, business_id),
  -- A business rule may target one category of that business (business + category precedence).
  CHECK (scope <> 'category' OR category_id IS NOT NULL),
  CHECK (scope <> 'platform' OR category_id IS NULL)
);
CREATE INDEX commission_notices_business_idx ON commission_notices (business_id, created_at DESC, id);
CREATE TRIGGER commission_notices_append_only BEFORE UPDATE OR DELETE ON commission_notices
  FOR EACH ROW EXECUTE FUNCTION append_only();

-- ---------------------------------------------------------------------------------------------
-- Central platform settings: maintenance mode and feature switches. A missing row means the
-- default (maintenance off, every feature on). Every change is audited with a reason.
CREATE TABLE platform_settings (
  key text PRIMARY KEY CHECK (key IN (
    'maintenance_mode', 'user_registration', 'business_registration', 'new_orders',
    'new_bookings', 'home_services', 'promo_codes', 'reviews')),
  enabled boolean NOT NULL,
  message jsonb CHECK (message IS NULL OR jsonb_typeof(message) = 'object'),
  reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  updated_by uuid NOT NULL REFERENCES admin_accounts (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------------------------
-- Low-stock alerts: one alert per crossing. The mark clears when stock is above the level again.
ALTER TABLE variants ADD COLUMN low_stock_alerted_at timestamptz;
ALTER TABLE business_settings ADD COLUMN notify_low_stock boolean NOT NULL DEFAULT true;

CREATE FUNCTION queue_low_stock_alerts(p_now timestamptz, p_limit integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  UPDATE variants SET low_stock_alerted_at = NULL
   WHERE low_stock_alerted_at IS NOT NULL
     AND stock_on_hand - stock_reserved > low_stock_threshold;
  WITH low AS (
    SELECT v.id, v.business_id, v.product_id
      FROM variants v
      JOIN products p ON p.id = v.product_id
     WHERE v.status = 'active' AND p.status = 'active'
       AND v.low_stock_alerted_at IS NULL
       AND v.stock_on_hand - v.stock_reserved <= v.low_stock_threshold
     ORDER BY v.updated_at
     LIMIT p_limit
     FOR UPDATE OF v SKIP LOCKED
  ), marked AS (
    UPDATE variants v SET low_stock_alerted_at = p_now FROM low WHERE v.id = low.id
    RETURNING v.id, v.business_id, v.product_id
  ), queued AS (
    INSERT INTO outbox (event_type, payload, available_at)
    SELECT 'inventory.low_stock',
           jsonb_build_object('variantId', id, 'businessId', business_id, 'productId', product_id),
           p_now
      FROM marked
    RETURNING 1
  )
  SELECT count(*) INTO n FROM queued;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Security incident register (docs/OPERATIONAL_READINESS.md). Append-only timeline.
CREATE TABLE security_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contained', 'resolved')),
  summary text NOT NULL CHECK (length(summary) BETWEEN 3 AND 4000),
  personal_data_involved boolean NOT NULL DEFAULT false,
  detected_at timestamptz NOT NULL,
  contained_at timestamptz,
  resolved_at timestamptz,
  owner_id uuid REFERENCES admin_accounts (id),
  created_by uuid NOT NULL REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL)),
  CHECK (status = 'open' OR contained_at IS NOT NULL)
);
CREATE INDEX security_incidents_recent_idx ON security_incidents (created_at DESC, id);
CREATE TRIGGER security_incidents_updated_at BEFORE UPDATE ON security_incidents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE security_incident_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES security_incidents (id),
  kind text NOT NULL CHECK (kind IN ('created', 'note', 'status', 'owner')),
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 2000),
  created_by uuid NOT NULL REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_incident_events_incident_idx ON security_incident_events (incident_id, created_at);
CREATE TRIGGER security_incident_events_append_only BEFORE UPDATE OR DELETE ON security_incident_events
  FOR EACH ROW EXECUTE FUNCTION append_only();

-- ---------------------------------------------------------------------------------------------
-- Risk flags for operations to review. Signals only: nothing is blocked automatically.
CREATE TABLE risk_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('payment_failures', 'refund_velocity', 'review_burst', 'business_cancellations')),
  subject_type text NOT NULL CHECK (subject_type IN ('user', 'business')),
  subject_id uuid NOT NULL,
  details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  review_note text CHECK (review_note IS NULL OR length(review_note) BETWEEN 3 AND 500),
  reviewed_by uuid REFERENCES admin_accounts (id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'open') = (reviewed_at IS NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL)),
  CHECK ((reviewed_at IS NULL) = (review_note IS NULL))
);
CREATE UNIQUE INDEX risk_flags_one_open_idx ON risk_flags (kind, subject_id) WHERE status = 'open';
CREATE INDEX risk_flags_recent_idx ON risk_flags (status, created_at DESC, id);

-- Raises a flag (and an admin alert through the outbox) when a subject crosses a threshold and
-- has no open flag of that kind. Thresholds are deliberately simple and documented.
CREATE FUNCTION flag_risk_signals(p_now timestamptz) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  WITH candidates AS (
    -- Five or more failed payments by one customer in 24 hours.
    SELECT 'payment_failures'::text AS kind, 'user'::text AS subject_type, o.user_id AS subject_id,
           jsonb_build_object('failedPayments', count(*), 'windowHours', 24) AS details
      FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.status = 'failed' AND p.updated_at > p_now - interval '24 hours'
     GROUP BY o.user_id HAVING count(*) >= 5
    UNION ALL
    -- Three or more refund requests on one customer's orders in 30 days.
    SELECT 'refund_velocity', 'user', o.user_id,
           jsonb_build_object('refundRequests', count(*), 'windowDays', 30)
      FROM refund_requests r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id
     WHERE r.created_at > p_now - interval '30 days'
     GROUP BY o.user_id HAVING count(*) >= 3
    UNION ALL
    -- Five or more reviews by one customer in 24 hours.
    SELECT 'review_burst', 'user', rv.user_id,
           jsonb_build_object('reviews', count(*), 'windowHours', 24)
      FROM reviews rv
     WHERE rv.created_at > p_now - interval '24 hours'
     GROUP BY rv.user_id HAVING count(*) >= 5
    UNION ALL
    -- Five or more appointments cancelled by one business in 7 days.
    SELECT 'business_cancellations', 'business', b.business_id,
           jsonb_build_object('cancelledByBusiness', count(*), 'windowDays', 7)
      FROM bookings b
     WHERE b.canceled_by = 'business' AND b.canceled_at > p_now - interval '7 days'
     GROUP BY b.business_id HAVING count(*) >= 5
  ), inserted AS (
    INSERT INTO risk_flags (kind, subject_type, subject_id, details, created_at)
    SELECT kind, subject_type, subject_id, details, p_now FROM candidates
    ON CONFLICT (kind, subject_id) WHERE status = 'open' DO NOTHING
    RETURNING id, kind, subject_type, subject_id
  ), queued AS (
    INSERT INTO outbox (event_type, payload, available_at)
    SELECT 'risk.flagged',
           jsonb_build_object('flagId', id, 'kind', kind, 'subjectType', subject_type, 'subjectId', subject_id),
           p_now
      FROM inserted
    RETURNING 1
  )
  SELECT count(*) INTO n FROM queued;
  RETURN n;
END $$;

-- Platform health: a warning for operations when notifications back up or fail, at most once an
-- hour. Inside the approved platforms only: the warning is an in-app admin alert.
CREATE FUNCTION check_platform_health(p_now timestamptz) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  oldest timestamptz;
  failed integer;
  attention integer;
BEGIN
  IF EXISTS (SELECT 1 FROM outbox WHERE event_type = 'system.health_warning'
              AND created_at > p_now - interval '1 hour') THEN
    RETURN 0;
  END IF;
  SELECT min(available_at) INTO oldest FROM outbox
   WHERE status = 'pending' AND event_type <> 'system.health_warning';
  SELECT count(*) INTO failed FROM outbox
   WHERE status = 'failed' AND updated_at > p_now - interval '1 hour';
  SELECT count(*) INTO attention FROM payments WHERE needs_attention;
  IF (oldest IS NOT NULL AND oldest < p_now - interval '15 minutes') OR failed > 0 OR attention > 0 THEN
    INSERT INTO outbox (event_type, payload, available_at, created_at)
    VALUES ('system.health_warning', jsonb_build_object(
      'outboxLagMinutes', CASE WHEN oldest IS NULL THEN 0
                               ELSE greatest(0, floor(extract(epoch FROM p_now - oldest) / 60))::int END,
      'failedEvents', failed,
      'paymentsNeedingAttention', attention), p_now, p_now);
    RETURN 1;
  END IF;
  RETURN 0;
END $$;

-- New admin alert types can be muted like the others.
ALTER TABLE admin_accounts DROP CONSTRAINT admin_accounts_muted_alert_types_check;
ALTER TABLE admin_accounts ADD CONSTRAINT admin_accounts_muted_alert_types_check
  CHECK (muted_alert_types <@ ARRAY['business.submitted', 'ticket.escalated', 'dispute.opened',
    'reconciliation.mismatch', 'risk.flagged', 'system.health_warning']::text[]);

-- ---------------------------------------------------------------------------------------------
-- Client error reports from the customer app and the portals, so crashes are visible to admins
-- without a monitoring service. No personal data: the message and stack are truncated and
-- stripped of email addresses and digits runs by the API before storage.
CREATE TABLE client_error_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app text NOT NULL CHECK (app IN ('customer', 'business', 'admin')),
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  app_version text NOT NULL CHECK (length(app_version) BETWEEN 1 AND 40),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
  stack text CHECK (stack IS NULL OR length(stack) <= 4000),
  route text CHECK (route IS NULL OR length(route) <= 200),
  user_id uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_error_reports_recent_idx ON client_error_reports (created_at DESC, id);

-- ---------------------------------------------------------------------------------------------
-- Platform-funded discounts: data structure only, switched off by constraint. Enabling them needs
-- the tax adviser's VAT treatment and a ledger design (ADR-0045, docs/PLATFORM_FUNDED_DISCOUNTS.md);
-- a later migration drops these two constraints after that approval.
ALTER TABLE promo_codes ADD COLUMN funded_by text NOT NULL DEFAULT 'business'
  CHECK (funded_by IN ('business', 'platform'));
ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_platform_funding_disabled
  CHECK (funded_by = 'business');
ALTER TABLE campaigns ADD COLUMN budget_fils integer CHECK (budget_fils IS NULL OR budget_fils > 0);
ALTER TABLE campaigns ADD CONSTRAINT campaigns_budget_disabled CHECK (budget_fils IS NULL);

-- ---------------------------------------------------------------------------------------------
-- Templates for the new in-app notices.
INSERT INTO notification_templates (event_type, locale, version, title, body) VALUES
  ('commission.notice', 'en', 1, 'Commission on your {mode} sales changes {when}',
   'From {when}, the platform commission for {scope} changes from {previous} to {rate}. Reason: {reason}. Sales before that date keep their rate.'),
  ('commission.notice', 'ar', 1, 'تتغير العمولة على مبيعات {mode} {when}',
   'اعتبارًا من {when} تتغير عمولة المنصة على {scope} من {previous} إلى {rate}. السبب: {reason}. تحتفظ المبيعات السابقة بنسبتها.'),
  ('inventory.low_stock', 'en', 1, 'Low stock: {product}',
   '{variant} has {available} left, at or below your low-stock level of {threshold}.'),
  ('inventory.low_stock', 'ar', 1, 'مخزون منخفض: {product}',
   'تبقّى {available} من {variant}، وهو عند حد المخزون المنخفض ({threshold}) أو أقل.')
ON CONFLICT DO NOTHING;
