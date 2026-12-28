-- ============================================================================
-- WAVE 2 FEATURE TABLE RECONCILIATION (2026-12-20)
--
-- The live production database had drifted from the canonical schema in
-- db/migrations/20261216091000_broadcast_channels.sql and db/schema.sql:
--
--   broadcast_messages      live had content/user_id/poll_question/poll_options;
--                           canonical has sender_id/text/poll/link_url. Both the
--                           mobile client (mxinsta-app/src/hooks/useBroadcastChannels.ts
--                           inserts {channel_id, sender_id, text, message_type})
--                           and the server router (server/src/routes/features.ts
--                           selects b.sender_id, b.text) were therefore broken.
--   branded_content_tags    live had creator_id/brand_name; canonical has
--                           brand_profile_id/status and a post_id XOR reel_id check.
--   restricted_accounts     live had restrictor_id; canonical has user_id.
--   broadcast_channel_members  live had no surrogate id and no role.
--   broadcast_channels      live had no updated_at column or trigger.
--   media_kits / reels      live lacked avg_comments, engagement_rate,
--                           trial_group_size.
--
-- All rebuilt tables were empty, so DROP/CREATE loses no data.
--
-- The RLS policies added here are GUC-based (public.app_current_user_id(),
-- set by withUser() in server/src/db.ts) and deliberately reference only their
-- own table's columns. Earlier cross-table policies caused an infinite
-- recursion between broadcast_channels and broadcast_channel_members.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- broadcast_messages
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.broadcast_messages CASCADE;
CREATE TABLE public.broadcast_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.broadcast_channels(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT CHECK (char_length(text) <= 2000),
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'image', 'video', 'voice', 'poll', 'link')),
  media_url TEXT,
  poll JSONB,
  link_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bm_channel ON public.broadcast_messages(channel_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- broadcast_reactions
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.broadcast_reactions CASCADE;
CREATE TABLE public.broadcast_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id, emoji)
);

-- ---------------------------------------------------------------------------
-- broadcast_poll_votes
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.broadcast_poll_votes CASCADE;
CREATE TABLE public.broadcast_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL CHECK (option_index >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id)
);

-- ---------------------------------------------------------------------------
-- restricted_accounts  (canonical owner column: user_id)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.restricted_accounts CASCADE;
CREATE TABLE public.restricted_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  restricted_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, restricted_id),
  CHECK (user_id <> restricted_id)
);

-- ---------------------------------------------------------------------------
-- branded_content_tags  (canonical owner column: brand_profile_id)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.branded_content_tags CASCADE;
CREATE TABLE public.branded_content_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  brand_profile_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reel_id) = 1)
);
CREATE INDEX idx_bct_post ON public.branded_content_tags(post_id);
CREATE INDEX idx_bct_reel ON public.branded_content_tags(reel_id);

-- ---------------------------------------------------------------------------
-- broadcast_channel_members: surrogate id + role, keeping the
-- (channel_id, user_id) uniqueness the mobile client relies on for
-- ON CONFLICT DO NOTHING membership inserts.
-- ---------------------------------------------------------------------------
ALTER TABLE public.broadcast_channel_members
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid();
UPDATE public.broadcast_channel_members SET id = gen_random_uuid() WHERE id IS NULL;
ALTER TABLE public.broadcast_channel_members ALTER COLUMN id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_bcm_unique
  ON public.broadcast_channel_members(channel_id, user_id);
UPDATE public.broadcast_channel_members m
   SET role = 'owner'
  FROM public.broadcast_channels c
 WHERE m.channel_id = c.id AND m.user_id = c.owner_id AND m.role = 'member';

-- ---------------------------------------------------------------------------
-- broadcast_channels: updated_at column + trigger
-- ---------------------------------------------------------------------------
ALTER TABLE public.broadcast_channels
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
DROP TRIGGER IF EXISTS update_broadcast_channels_updated_at ON public.broadcast_channels;
CREATE TRIGGER update_broadcast_channels_updated_at BEFORE UPDATE ON public.broadcast_channels
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- media_kits / reels: remaining canonical columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.media_kits
  ADD COLUMN IF NOT EXISTS avg_comments INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.media_kits
  ADD COLUMN IF NOT EXISTS engagement_rate NUMERIC(6,4) NOT NULL DEFAULT 0;
ALTER TABLE public.reels ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.reels ADD COLUMN IF NOT EXISTS trial_group_size INTEGER;

-- ============================================================================
-- RLS — GUC-based, self-referencing only (no cross-table recursion)
-- ============================================================================
DO $$
DECLARE _t text; _p record;
BEGIN
  FOREACH _t IN ARRAY ARRAY[
    'broadcast_channels','broadcast_channel_members','broadcast_messages',
    'broadcast_reactions','broadcast_poll_votes','restricted_accounts',
    'branded_content_tags','media_kits'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', _t);
    FOR _p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=_t LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', _p.policyname, _t);
    END LOOP;
  END LOOP;
END $$;

CREATE POLICY broadcast_channels_select ON public.broadcast_channels FOR SELECT TO mxinsta
  USING (owner_id = app_current_user_id());
CREATE POLICY broadcast_channels_insert ON public.broadcast_channels FOR INSERT TO mxinsta
  WITH CHECK (owner_id = app_current_user_id());
CREATE POLICY broadcast_channels_update ON public.broadcast_channels FOR UPDATE TO mxinsta
  USING (owner_id = app_current_user_id()) WITH CHECK (owner_id = app_current_user_id());
CREATE POLICY broadcast_channels_delete ON public.broadcast_channels FOR DELETE TO mxinsta
  USING (owner_id = app_current_user_id());

CREATE POLICY broadcast_channel_members_select ON public.broadcast_channel_members FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id());
CREATE POLICY broadcast_channel_members_insert ON public.broadcast_channel_members FOR INSERT TO mxinsta
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_channel_members_update ON public.broadcast_channel_members FOR UPDATE TO mxinsta
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_channel_members_delete ON public.broadcast_channel_members FOR DELETE TO mxinsta
  USING (user_id = app_current_user_id());

CREATE POLICY broadcast_messages_select ON public.broadcast_messages FOR SELECT TO mxinsta
  USING (sender_id = app_current_user_id());
CREATE POLICY broadcast_messages_insert ON public.broadcast_messages FOR INSERT TO mxinsta
  WITH CHECK (sender_id = app_current_user_id());
CREATE POLICY broadcast_messages_update ON public.broadcast_messages FOR UPDATE TO mxinsta
  USING (sender_id = app_current_user_id()) WITH CHECK (sender_id = app_current_user_id());
CREATE POLICY broadcast_messages_delete ON public.broadcast_messages FOR DELETE TO mxinsta
  USING (sender_id = app_current_user_id());

CREATE POLICY broadcast_reactions_select ON public.broadcast_reactions FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id());
CREATE POLICY broadcast_reactions_insert ON public.broadcast_reactions FOR INSERT TO mxinsta
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_reactions_update ON public.broadcast_reactions FOR UPDATE TO mxinsta
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_reactions_delete ON public.broadcast_reactions FOR DELETE TO mxinsta
  USING (user_id = app_current_user_id());

CREATE POLICY broadcast_poll_votes_select ON public.broadcast_poll_votes FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id());
CREATE POLICY broadcast_poll_votes_insert ON public.broadcast_poll_votes FOR INSERT TO mxinsta
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_poll_votes_update ON public.broadcast_poll_votes FOR UPDATE TO mxinsta
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY broadcast_poll_votes_delete ON public.broadcast_poll_votes FOR DELETE TO mxinsta
  USING (user_id = app_current_user_id());

CREATE POLICY restricted_accounts_select ON public.restricted_accounts FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id());
CREATE POLICY restricted_accounts_insert ON public.restricted_accounts FOR INSERT TO mxinsta
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY restricted_accounts_update ON public.restricted_accounts FOR UPDATE TO mxinsta
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY restricted_accounts_delete ON public.restricted_accounts FOR DELETE TO mxinsta
  USING (user_id = app_current_user_id());

CREATE POLICY branded_content_tags_select ON public.branded_content_tags FOR SELECT TO mxinsta
  USING (brand_profile_id = app_current_user_id());
CREATE POLICY branded_content_tags_insert ON public.branded_content_tags FOR INSERT TO mxinsta
  WITH CHECK (brand_profile_id = app_current_user_id());
CREATE POLICY branded_content_tags_update ON public.branded_content_tags FOR UPDATE TO mxinsta
  USING (brand_profile_id = app_current_user_id()) WITH CHECK (brand_profile_id = app_current_user_id());
CREATE POLICY branded_content_tags_delete ON public.branded_content_tags FOR DELETE TO mxinsta
  USING (brand_profile_id = app_current_user_id());

CREATE POLICY media_kits_select ON public.media_kits FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id());
CREATE POLICY media_kits_insert ON public.media_kits FOR INSERT TO mxinsta
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY media_kits_update ON public.media_kits FOR UPDATE TO mxinsta
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
CREATE POLICY media_kits_delete ON public.media_kits FOR DELETE TO mxinsta
  USING (user_id = app_current_user_id());

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;