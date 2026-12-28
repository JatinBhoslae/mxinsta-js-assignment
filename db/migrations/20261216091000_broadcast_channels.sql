-- ============================================================================
-- BROADCAST CHANNELS
-- Creator-owned one-to-many channels: owner posts, members react/vote.
-- ============================================================================
SET search_path = public;

CREATE TABLE IF NOT EXISTS public.broadcast_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description TEXT,
  avatar_url TEXT,
  invite_link_code TEXT UNIQUE,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bc_owner ON public.broadcast_channels(owner_id);

CREATE TABLE IF NOT EXISTS public.broadcast_channel_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.broadcast_channels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(channel_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_bcm_user ON public.broadcast_channel_members(user_id);

CREATE TABLE IF NOT EXISTS public.broadcast_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.broadcast_channels(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT CHECK (char_length(text) <= 2000),
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'video', 'voice', 'poll', 'link')),
  media_url TEXT,
  poll JSONB,
  link_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bm_channel ON public.broadcast_messages(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.broadcast_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.broadcast_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL CHECK (option_index >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id)
);

-- ============================================================================
-- RESTRICT (soft-moderation: hidden comments, read w/o read receipt)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.restricted_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  restricted_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, restricted_id)
);

-- ============================================================================
-- PROFESSIONAL DASHBOARD / MEDIA KIT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.media_kits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  headline TEXT,
  categories TEXT[] NOT NULL DEFAULT '{}',
  audience_gender_split JSONB NOT NULL DEFAULT '{"male":0,"female":0}'::jsonb,
  audience_top_locations TEXT[] NOT NULL DEFAULT '{}',
  audience_age_ranges JSONB NOT NULL DEFAULT '{}'::jsonb,
  avg_likes INTEGER NOT NULL DEFAULT 0,
  avg_comments INTEGER NOT NULL DEFAULT 0,
  avg_reach INTEGER NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(6,4) NOT NULL DEFAULT 0,
  starting_rate NUMERIC(14,2),
  contact_email TEXT,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- BRANDED CONTENT / PAID PARTNERSHIP
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.branded_content_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  brand_profile_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reel_id) = 1)
);

-- ============================================================================
-- TRIAL REELS
-- ============================================================================
ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_group_size INTEGER;

-- ============================================================================
-- FTS for translation helper (caption languages)
-- ============================================================================
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS language TEXT;

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS language TEXT;

-- ============================================================================
-- updated_at trigger for channels
-- ============================================================================
DROP TRIGGER IF EXISTS update_broadcast_channels_updated_at ON public.broadcast_channels;
CREATE TRIGGER update_broadcast_channels_updated_at BEFORE UPDATE ON public.broadcast_channels
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;
