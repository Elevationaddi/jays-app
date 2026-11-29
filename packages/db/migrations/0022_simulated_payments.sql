-- Simulated payment system state (ADR-0041).
-- The simulated provider used to keep its intents, refunds and payouts in memory, which only works
-- with one long-running API process. On Vercel every request can reach a different function
-- instance, so its state now lives here. These tables are the *simulated provider's own books*,
-- kept apart from our ledger, so reconciliation still compares two independent records.
-- No card details or other payment credentials are ever stored: the simulation collects none.
CREATE TABLE simulated_psp_objects (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('intent', 'refund', 'payout', 'account')),
  idempotency_key text NOT NULL,
  status text NOT NULL,
  intent_id text,
  amount_fils integer CHECK (amount_fils IS NULL OR amount_fils >= 0),
  currency char(3),
  client_secret text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, idempotency_key)
);
CREATE INDEX simulated_psp_objects_updated_idx ON simulated_psp_objects (updated_at);
CREATE INDEX simulated_psp_objects_intent_idx ON simulated_psp_objects (intent_id)
  WHERE intent_id IS NOT NULL;

-- Signed webhook events the simulated provider still has to deliver. Delivered right away when
-- possible, otherwise retried by the every-minute cron route, like a real provider's retries.
CREATE TABLE simulated_psp_events (
  id text PRIMARY KEY,
  body text NOT NULL,
  headers jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  delivered_at timestamptz,
  last_error text
);
CREATE INDEX simulated_psp_events_pending_idx ON simulated_psp_events (next_attempt_at)
  WHERE delivered_at IS NULL;
