-- Invitation links for people who do not have an account yet (audit P1-5; ADR-0046). The link
-- carries a random token; only its SHA-256 is stored. It is bound to the email or phone it was
-- made for: whoever opens it must sign up or sign in with that verified contact, so a forwarded
-- link is useless. One use, seven days, revocable. Nothing is emailed (no provider is approved);
-- the inviter copies the link.
CREATE TABLE business_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses (id),
  token_hash text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  contact_kind text NOT NULL CHECK (contact_kind IN ('email', 'phone')),
  contact text NOT NULL CHECK (length(contact) BETWEEN 3 AND 254),
  permissions text[] NOT NULL CHECK (
    cardinality(permissions) >= 1
    AND permissions <@ ARRAY['owner', 'manager', 'fulfillment', 'scheduler', 'finance', 'professional']::text[]
  ),
  invited_by uuid NOT NULL REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  accepted_by uuid REFERENCES users (id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((accepted_by IS NULL) = (accepted_at IS NULL)),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);
CREATE INDEX business_invitations_business_idx ON business_invitations (business_id, created_at DESC);
