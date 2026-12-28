-- ============================================================================
-- LIVE STREAMING SCHEMA CONSOLIDATION (2026-12-21)
--
-- Reproduces the live_rooms-related schema that exists in production but was
-- created via ad-hoc SQL (never captured in a migration). Everything here is
-- written to be a NO-OP against the current prod shape and safe on a fresh
-- database — nothing that exists in prod is dropped or narrowed.
--
-- Covered (verified against information_schema / pg_constraint / pg_indexes /
-- pg_class on the live DB, 2026-12-21):
--   * live_rooms: 'scheduled' status, listener_count, speaker_count,
--     scheduled_live_at, reminder_sent + the partial reminder index.
--   * live_room_guests: table, state CHECK, unique (room_id, user_id),
--     room+state index. (Backs /data/live-rooms/:id/guests|invite-guest|respond.)
--   * live_badge_tiers: table, unique name, price CHECK.
--   * live_room_badges: table, unique (room_id, user_id), room index,
--     FKs incl. tier ON DELETE RESTRICT.
--   * purchase_live_badge(): SECURITY DEFINER wallet debit/credit + badge
--     grant, backing /data/live-rooms/:id/purchase-badge.
--   * live_tips.recipient_id: backfill from live_streams.creator_id and a
--     BEFORE INSERT trigger that fills it when clients omit it (earnings
--     attribution) — clients insert live_id/sender_id/amount only.
--
-- RLS: none of the live_* tables carry policies in prod (pg_policy count = 0);
-- access is enforced server-side (data.ts allowlists + dedicated routes).
-- This migration therefore adds NO RLS, matching prod.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- 1. live_rooms — scheduled-live support (BUILD 4d) + viewer/speaker counts.
--    scheduled_live_at / reminder_sent already exist in prod; the ADD COLUMN
--    IF NOT EXISTS statements keep this migration idempotent there while a
--    fresh database gets them for the first time.
-- ---------------------------------------------------------------------------
ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS scheduled_live_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_sent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS listener_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS speaker_count INTEGER DEFAULT 1;

-- 'scheduled' is a live status value (status CHECK in prod allows
-- live/ended/scheduled). Widen the constraint only if it lacks 'scheduled'.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.live_rooms'::regclass
      AND conname = 'live_rooms_status_check'
      AND pg_get_constraintdef(oid) LIKE '%scheduled%'
  ) THEN
    ALTER TABLE public.live_rooms DROP CONSTRAINT IF EXISTS live_rooms_status_check;
    ALTER TABLE public.live_rooms
      ADD CONSTRAINT live_rooms_status_check
      CHECK (status IN ('live', 'ended', 'scheduled'));
  END IF;
END $$;

-- Partial index used by the scheduled-live reminder cron
-- (server/src/jobs/scheduledLive.ts): scheduled rooms still awaiting a reminder.
CREATE INDEX IF NOT EXISTS idx_live_rooms_scheduled
  ON public.live_rooms (scheduled_live_at)
  WHERE status = 'scheduled' AND reminder_sent = false;

-- ---------------------------------------------------------------------------
-- 2. live_room_guests — co-host queue (up to 4 participants: host + 3 guests).
--    Backs GET /data/live-rooms/:id/guests, POST .../invite-guest and
--    POST .../respond (server/src/routes/data.ts Wave C BUILD 1 routes).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_room_guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('pending', 'accepted', 'removed')),
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_room_guests_room
  ON public.live_room_guests (room_id, state);

-- ---------------------------------------------------------------------------
-- 3. live_badge_tiers — purchasable badge tiers for live rooms (Wave E 3).
--    Backs GET /data/live-rooms/badge-tiers. Seeded tiers use ON CONFLICT on
--    the unique name so re-running never duplicates them.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_badge_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.live_badge_tiers (name, price, sort_order, is_active) VALUES
  ('Supporter', 1.99,  1, true),
  ('Super Fan', 4.99,  2, true),
  ('VIP',       9.99,  3, true),
  ('Legend',   24.99,  4, true)
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. live_room_badges — the granted badge (one per room per buyer).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_room_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tier_id UUID NOT NULL REFERENCES public.live_badge_tiers(id) ON DELETE RESTRICT,
  host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_room_badges_room
  ON public.live_room_badges (room_id, tier_id);

-- ---------------------------------------------------------------------------
-- 5. purchase_live_badge() — SECURITY DEFINER wallet debit/credit + badge
--    grant, backing POST /data/live-rooms/:id/purchase-badge. The caller id
--    is passed explicitly by the route (same posture as purchase_gift), so a
--    client can never charge another wallet. Body matches the prod function
--    byte-for-byte in behaviour; CREATE OR REPLACE keeps it idempotent.
--    Dependencies: ensure_wallet() and wallets/wallet_transactions (pre-existing).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purchase_live_badge(
  p_user_id uuid,
  p_room_id uuid,
  p_tier_id uuid
)
RETURNS public.live_room_badges
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.live_rooms%ROWTYPE;
  v_tier public.live_badge_tiers%ROWTYPE;
  v_bal NUMERIC;
  v_badge public.live_room_badges;
BEGIN
  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Live room not found'; END IF;
  IF v_room.host_id = p_user_id THEN RAISE EXCEPTION 'Hosts cannot buy badges in their own room'; END IF;

  SELECT * INTO v_tier FROM public.live_badge_tiers WHERE id = p_tier_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Badge tier not available'; END IF;

  PERFORM public.ensure_wallet(p_user_id);
  SELECT balance INTO v_bal FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  IF v_bal < v_tier.price THEN RAISE EXCEPTION 'Insufficient balance'; END IF;

  UPDATE public.wallets SET balance = balance - v_tier.price WHERE user_id = p_user_id RETURNING balance INTO v_bal;
  INSERT INTO public.wallet_transactions (user_id, amount, type, ref_type, ref_id)
    VALUES (p_user_id, -v_tier.price, 'purchase', 'live_badge', p_room_id);
  INSERT INTO public.live_room_badges (room_id, user_id, tier_id, host_id)
    VALUES (p_room_id, p_user_id, p_tier_id, v_room.host_id)
    ON CONFLICT (room_id, user_id) DO UPDATE
      SET tier_id = EXCLUDED.tier_id, purchased_at = now()
    RETURNING * INTO v_badge;

  PERFORM public.ensure_wallet(v_room.host_id);
  UPDATE public.wallets SET balance = balance + v_tier.price WHERE user_id = v_room.host_id;
  INSERT INTO public.wallet_transactions (user_id, amount, type, ref_type, ref_id)
    VALUES (v_room.host_id, v_tier.price, 'earnings', 'live_badge', p_room_id);

  RETURN v_badge;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. live_tips.recipient_id — earnings attribution.
--    Clients (web + mobile) insert live_id/sender_id/amount WITHOUT
--    recipient_id, so tips used to land with recipient_id = NULL and never
--    attributed to the creator. 20261220050000 made the column nullable;
--    this backfills history and fills it on every future insert.
-- ---------------------------------------------------------------------------
UPDATE public.live_tips t
SET recipient_id = s.creator_id
FROM public.live_streams s
WHERE t.live_id = s.id AND t.recipient_id IS NULL;

CREATE OR REPLACE FUNCTION public.live_tips_default_recipient()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.recipient_id IS NULL THEN
    SELECT creator_id INTO NEW.recipient_id
    FROM public.live_streams
    WHERE id = NEW.live_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_live_tips_default_recipient ON public.live_tips;
CREATE TRIGGER trg_live_tips_default_recipient
  BEFORE INSERT ON public.live_tips
  FOR EACH ROW
  EXECUTE FUNCTION public.live_tips_default_recipient();