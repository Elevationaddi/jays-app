-- Staging demonstration portal (ADR-0049).
--
-- Kept in its own schema, `demo_portal`, so that the protected staging reset (which drops and
-- rebuilds the `public` schema with every migration and the fictional demo data) keeps the
-- enrolled portal operators. Every statement is idempotent for the same reason: after a reset
-- this migration runs again against the surviving schema. Nothing here references `public`.
--
-- The tables are created in every environment (migrations are the same everywhere), but the API
-- only serves the portal with APP_ENV=staging and DEMO_PORTAL=on; production refuses that switch,
-- so in production these tables stay empty.
CREATE SCHEMA IF NOT EXISTS demo_portal;

-- People allowed to use the portal: the founder and testers the founder enrols. Each signs in
-- with an authenticator app (TOTP); the secret is encrypted with the API's MFA_ENCRYPTION_KEY.
CREATE TABLE IF NOT EXISTS demo_portal.operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 60),
  totp_secret_enc text,
  last_step bigint,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  enrolled_at timestamptz,
  last_sign_in_at timestamptz,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS demo_portal_operators_label_idx
  ON demo_portal.operators (lower(label)) WHERE revoked_at IS NULL;

-- Single-use enrolment links (24 hours). Only a hash of the token is stored.
CREATE TABLE IF NOT EXISTS demo_portal.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES demo_portal.operators (id),
  token_hash text NOT NULL UNIQUE,
  pending_secret_enc text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Portal sign-in sessions (12 hours). Only a hash of the token is stored.
CREATE TABLE IF NOT EXISTS demo_portal.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES demo_portal.operators (id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One-time codes that move a signed-in operator into one demo account (two minutes, single use).
-- subject_id is a users.id or admin_accounts.id; there is deliberately no foreign key, because
-- `public` is rebuilt on every reset.
CREATE TABLE IF NOT EXISTS demo_portal.handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  operator_id uuid NOT NULL REFERENCES demo_portal.operators (id),
  persona text NOT NULL,
  app text NOT NULL CHECK (app IN ('customer', 'business', 'admin')),
  audience text NOT NULL CHECK (audience IN ('user', 'admin')),
  subject_id uuid NOT NULL,
  business_id uuid,
  workspace text CHECK (workspace IN ('shop', 'services')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- What operators did in the portal (sign-ins, switches, resets, enrolments). Append-only.
CREATE TABLE IF NOT EXISTS demo_portal.events (
  id bigserial PRIMARY KEY,
  operator_id uuid REFERENCES demo_portal.operators (id),
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demo_portal_events_created_idx ON demo_portal.events (created_at DESC);

-- Demo-data resets (the last one is shown in the portal).
CREATE TABLE IF NOT EXISTS demo_portal.resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid REFERENCES demo_portal.operators (id),
  status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
  detail text,
  summary jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
