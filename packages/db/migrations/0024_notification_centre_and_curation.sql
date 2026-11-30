-- Phase 17 (ADR-0043): the founder's brief of 30 November 2026.
-- Notification preferences and the admin notification centre, account security for signed-in
-- users, admin curation of featured products and businesses, and promotion code eligibility.

-- ---------------------------------------------------------------------------------------------
-- Customer and business-user notification preferences. Only optional in-app categories can be
-- muted; order, booking, refund, support and security notices always arrive.
ALTER TABLE users ADD COLUMN muted_notification_types text[] NOT NULL DEFAULT '{}'
  CHECK (muted_notification_types <@ ARRAY['reminders', 'review_replies', 'back_in_stock', 'waitlist']::text[]);

-- Admin notification centre. One alert per outbox event, shown to every admin whose role holds
-- the capability; read state is kept per admin.
CREATE TABLE admin_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_id uuid NOT NULL UNIQUE REFERENCES outbox (id),
  event_type text NOT NULL CHECK (event_type ~ '^[a-z_]+(\.[a-z_]+)+$'),
  capability text NOT NULL CHECK (capability ~ '^[a-z_]+\.[a-z_]+$'),
  title jsonb NOT NULL CHECK (jsonb_typeof(title) = 'object'),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
  link text CHECK (link IS NULL OR (link ~ '^/admin/' AND length(link) <= 300)),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_alerts_recent_idx ON admin_alerts (created_at DESC, id);

CREATE TABLE admin_alert_reads (
  admin_id uuid NOT NULL REFERENCES admin_accounts (id),
  alert_id uuid NOT NULL REFERENCES admin_alerts (id),
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (admin_id, alert_id)
);

ALTER TABLE admin_accounts ADD COLUMN muted_alert_types text[] NOT NULL DEFAULT '{}'
  CHECK (muted_alert_types <@ ARRAY['business.submitted', 'ticket.escalated', 'dispute.opened', 'reconciliation.mismatch']::text[]);

-- ---------------------------------------------------------------------------------------------
-- Account security: a signed-in user can change their password (which ends their other sessions)
-- and end any one of their sessions.
ALTER TABLE sessions DROP CONSTRAINT sessions_revoke_reason_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_revoke_reason_check
  CHECK (revoke_reason IN ('logout', 'refresh_reuse', 'password_reset', 'admin', 'account_deleted',
                           'password_change', 'user'));

-- ---------------------------------------------------------------------------------------------
-- Featured products and businesses, chosen by operations for the customer homes. Featuring never
-- changes ranking elsewhere and is not paid placement.
CREATE TABLE featured_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('product', 'business')),
  mode text NOT NULL CHECK (mode IN ('shop', 'services')),
  business_id uuid NOT NULL REFERENCES businesses (id),
  product_id uuid REFERENCES products (id),
  position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 999),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by uuid NOT NULL REFERENCES admin_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'product') = (product_id IS NOT NULL)),
  CHECK (kind <> 'product' OR mode = 'shop'),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE UNIQUE INDEX featured_items_product_idx ON featured_items (product_id) WHERE kind = 'product';
CREATE UNIQUE INDEX featured_items_business_idx ON featured_items (mode, business_id)
  WHERE kind = 'business';

-- ---------------------------------------------------------------------------------------------
-- Promotion code eligibility. Empty lists mean every product or service of the business. When a
-- code names products, services or categories, only those lines are discounted, and the minimum
-- spend is judged on them. A first-purchase code only works for a customer with no paid order
-- or confirmed booking at that business.
ALTER TABLE promo_codes ADD COLUMN eligible_product_ids uuid[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(eligible_product_ids) <= 100);
ALTER TABLE promo_codes ADD COLUMN eligible_service_ids uuid[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(eligible_service_ids) <= 100);
ALTER TABLE promo_codes ADD COLUMN eligible_category_ids uuid[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(eligible_category_ids) <= 20);
ALTER TABLE promo_codes ADD COLUMN first_purchase_only boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------------------------
-- New in-app notices: business review outcomes, commission changes and security notices.
INSERT INTO notification_templates (event_type, locale, version, title, body) VALUES
  ('business.approved', 'en', 1, '{business} is approved',
   'Your business passed review. You can now sell or take bookings for the approved activities.'),
  ('business.approved', 'ar', 1, 'تمت الموافقة على {business}',
   'اجتاز نشاطك التجاري المراجعة. يمكنك الآن البيع أو استقبال الحجوزات للأنشطة المعتمدة.'),
  ('business.rejected', 'en', 1, '{business} needs changes',
   'Your application was not approved. Reason: {reason}. Update it and submit it again.'),
  ('business.rejected', 'ar', 1, '{business} يحتاج إلى تعديلات',
   'لم تتم الموافقة على طلبك. السبب: {reason}. حدّثه وأرسله مرة أخرى.'),
  ('business.suspended', 'en', 1, '{business} is suspended',
   'Your business is paused on JAYS. Reason: {reason}. Contact support for help.'),
  ('business.suspended', 'ar', 1, 'تم إيقاف {business}',
   'تم إيقاف نشاطك التجاري مؤقتًا على JAYS. السبب: {reason}. تواصل مع الدعم للمساعدة.'),
  ('business.reactivated', 'en', 1, '{business} is active again',
   'Your business is visible to customers again.'),
  ('business.reactivated', 'ar', 1, '{business} نشط مرة أخرى',
   'أصبح نشاطك التجاري ظاهرًا للعملاء مرة أخرى.'),
  ('commission.changed', 'en', 1, 'Your commission changes {when}',
   'From {when}, the platform commission on your {mode} sales is {rate}. Earlier sales are not affected.'),
  ('commission.changed', 'ar', 1, 'تتغير عمولتك {when}',
   'اعتبارًا من {when}، تصبح عمولة المنصة على مبيعات {mode} لديك {rate}. لا تتأثر المبيعات السابقة.'),
  ('security.password_changed', 'en', 1, 'Your password was changed',
   'Your password was changed and your other devices were signed out. If this was not you, contact support now.'),
  ('security.password_changed', 'ar', 1, 'تم تغيير كلمة المرور',
   'تم تغيير كلمة المرور وتسجيل الخروج من أجهزتك الأخرى. إذا لم تقم بذلك، تواصل مع الدعم فورًا.')
ON CONFLICT DO NOTHING;
