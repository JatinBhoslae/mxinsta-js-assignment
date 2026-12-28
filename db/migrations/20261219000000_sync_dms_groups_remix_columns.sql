-- ============================================================================
-- SYNC: columns that exist in app code / live DB but are missing from
-- db/schema.sql. Additive only — every statement is idempotent and safe to
-- re-run. Covers the DM features (typed messages, reactions, edit/unsend,
-- shared posts), group chats, reel remixes, and vanish mode.
-- ============================================================================
SET search_path = public;

-- ============================================================================
-- messages: typed/rich message columns used by useMessages + ShareModal
-- ============================================================================
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_unsent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_reel_id UUID REFERENCES public.reels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_profile_id UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON public.messages(reply_to_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages(conversation_id, created_at);

-- ============================================================================
-- conversations: group chat + vanish mode columns
-- (server /data/group-chats inserts is_group, title, group_avatar;
--  ChatView reads/writes vanish_mode)
-- ============================================================================
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS group_avatar TEXT,
  ADD COLUMN IF NOT EXISTS vanish_mode BOOLEAN NOT NULL DEFAULT false;

-- ============================================================================
-- conversation_participants: group admin flag
-- (server group-chats route and participants endpoint reference is_admin)
-- ============================================================================
ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

-- ============================================================================
-- reels: remix + publishing status columns
-- (useReels types, ReelCard remix attribution, Create.tsx remix insert,
--  useLiveRooms useCreateRemix inserts remix_parent_id/remix_type/status)
-- ============================================================================
ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS remix_parent_id UUID REFERENCES public.reels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS remix_type TEXT,
  ADD COLUMN IF NOT EXISTS is_remixable BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS audio_track_id UUID REFERENCES public.audio_tracks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reels_remix_parent ON public.reels(remix_parent_id);

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;