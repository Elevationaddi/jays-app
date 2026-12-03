-- Optional two-factor sign-in for customers and business users (audit P2-7; ADR-0046). Intended
-- for business owners, who control payouts; anyone may switch it on. The TOTP secret is sealed
-- with MFA_ENCRYPTION_KEY like admin secrets. A pending secret waits for its first code.
ALTER TABLE users
  ADD COLUMN mfa_secret_enc text,
  ADD COLUMN mfa_pending_secret_enc text,
  ADD COLUMN mfa_enabled_at timestamptz,
  ADD COLUMN mfa_last_step bigint,
  ADD CONSTRAINT users_mfa_enabled_has_secret CHECK ((mfa_enabled_at IS NULL) = (mfa_secret_enc IS NULL));

INSERT INTO notification_templates (event_type, locale, version, title, body) VALUES
  ('security.two_factor_changed', 'en', 1, 'Two-step sign-in changed',
   'Two-step sign-in was {state} on your account. If this was not you, contact support now.'),
  ('security.two_factor_changed', 'ar', 1, 'تغيّر التحقق بخطوتين',
   'تم {state} التحقق بخطوتين في حسابك. إذا لم تقم بذلك، تواصل مع الدعم فورًا.')
ON CONFLICT DO NOTHING;
