-- ============================================================================
-- MXInsta — External payment processor support (Dec 2026 gap fix #1)
--
-- Adds the `payment_intents` table backing the new pluggable payments module
-- (server/src/utils/payments.ts + server/src/routes/payments.ts). Wallet
-- top-ups previously credited the wallet directly through the wallet_topup()
-- RPC with no external processor; this table gives each top-up an intent row
-- so a real provider (Stripe) — or the mock provider in demo/dev — can be
-- correlated with exactly one wallet credit.
--
-- Idempotency: external_id / client_secret are UNIQUE (partial) and the
-- webhook handler checks status='succeeded' before crediting, so a provider
-- webhook that fires twice (or a client retry) credits the wallet exactly
-- once.
--
-- Money still only ever moves through wallet_topup() (SECURITY DEFINER:
-- updates wallets.balance + appends the wallet_transactions row, type=
-- 'topup', atomically). This table never holds money.
--
-- RLS: deliberately NOT enabled — same posture as wallets /
-- wallet_transactions (RLS off, owner `postgres`): the only writer is the
-- Express payments route on the plain pool, and clients never read this
-- table directly (status is returned in the /payments/topup response).
-- Matches the live-DB state applied 2026-12-21.
--
-- PRIVILEGES: apply as `postgres` superuser (matches every other migration):
--     psql -h 127.0.0.1 -U postgres -d mxinsta -f 20261221200000_payment_intents.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS payment_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'mock'
    CHECK (provider IN ('mock', 'stripe')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0 AND amount <= 10000),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'succeeded', 'failed', 'cancelled')),
  -- Provider-side identifiers (mock: mock_charge_..., stripe: cs_...).
  provider_charge_id TEXT,
  -- Mock provider: the single-use secret the client redeems at /payments/webhook.
  client_secret TEXT,
  -- Provider event id used for webhook idempotency (stripe: evt_...).
  external_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_intents_user ON payment_intents(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_status ON payment_intents(status);
-- Webhook correlation: look up by provider charge id / event id.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_external
  ON payment_intents(external_id) WHERE external_id IS NOT NULL;
-- Mock webhook redemption: look up by client_secret (single-use).
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_client_secret
  ON payment_intents(client_secret) WHERE client_secret IS NOT NULL;

GRANT ALL ON TABLE payment_intents TO mxinsta;