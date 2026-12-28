-- ============================================================================
-- Creator marketplace: brand-deal negotiation support
-- ============================================================================
-- Extends public.marketplace_offers (created live 2026-12-20, see
-- 20261220010000_wave2_missing_tables.sql) for the dedicated /marketplace
-- REST flow (server/src/routes/marketplace.ts):
--
--   1. status check widened: 'pending' -> 'accepted' | 'declined' |
--      'countered'  (negotiation: the creator counters, the brand can then
--      accept or decline; brand-originated rows start at 'pending').
--   2. new columns:
--        niche      TEXT      — creator niche/category surfaced on the offer
--                               (denormalised at insert from profiles for
--                               fast niche filtering; NULL = use live profile).
--        countered_by UUID    — who sent the latest counter (users.id).
--        history    JSONB     — append-only negotiation trail
--                               [{ by, action, rate, message, at }, ...].
--
-- The live table also carries (production-only, from the original wave-2
-- reconciliation) NOT NULL user_id + CHECK (brand_id = user_id); inserts
-- therefore set user_id = brand_id. RLS: the existing policies already let a
-- user SELECT/UPDATE rows where they are brand_id OR creator_id, and INSERT
-- only as the brand (brand_id = app_current_user_id()). No policy changes
-- needed — the dedicated routes run inside withUser() so RLS enforces them.
-- All statements additive and idempotent.

-- 1. Widen the status check constraint.
ALTER TABLE public.marketplace_offers
  DROP CONSTRAINT IF EXISTS marketplace_offers_status_check;

ALTER TABLE public.marketplace_offers
  ADD CONSTRAINT marketplace_offers_status_check
  CHECK (status IN ('pending', 'accepted', 'declined', 'countered'));

-- 2. Negotiation columns.
ALTER TABLE public.marketplace_offers
  ADD COLUMN IF NOT EXISTS niche TEXT,
  ADD COLUMN IF NOT EXISTS countered_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS history JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Support index for niche filtering on the browse route.
CREATE INDEX IF NOT EXISTS idx_marketplace_offers_niche
  ON public.marketplace_offers(niche)
  WHERE niche IS NOT NULL;