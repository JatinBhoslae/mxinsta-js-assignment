-- ============================================================================
-- PRODUCTION SCHEMA DRIFT REMEDIATION (2026-12-20)
--
-- The production database (`mxinsta` @ 100.110.85.60:5432) had drifted from
-- the canonical schema in db/schema.sql + db/migrations/*.sql. A read-only
-- audit (information_schema / pg_catalog) confirmed 28 missing columns and 1
-- missing table across 7 migration files that were only PARTIALLY applied.
--
-- These are NOT cosmetic. The following were returning HTTP 500 on live
-- production routes at the time of this migration:
--
--   GET  /api/data/posts?select=id,language
--        -> 500 {"error":"column \"language\" does not exist"}
--   GET  /api/data/reels?select=id,language
--        -> 500 {"error":"column \"language\" does not exist"}
--   GET  /api/data/profiles?select=translate_posts,translate_dms
--        -> 500 {"error":"column \"translate_posts\" does not exist"}
--   PATCH /api/data/conversations?id=eq.<id>   {"is_muted":false}
--        -> 500 {"error":"column \"is_muted\" of relation \"conversations\" does not exist"}
--   PATCH /api/data/conversations?id=eq.<id>   {"is_pinned":false}
--        -> 500 {"error":"column \"is_pinned\" of relation \"conversations\" does not exist"}
--   PATCH /api/data/conversations?id=eq.<id>   {"is_archived":false}
--        -> 500 {"error":"column \"is_archived\" of relation \"conversations\" does not exist"}
--   PATCH /api/data/conversation_participants  {"hidden_at":"..."}
--        -> 500 {"error":"column \"hidden_at\" of relation \"conversation_participants\" does not exist"}
--
-- The four conversation columns broke these user-facing web features
-- (src/hooks/useConversations.ts):
--   useToggleMuteConversation     (line 228)  -> mute a DM
--   useTogglePinConversation      (line 250)  -> pin a DM
--   useToggleArchiveConversation  (line 276)  -> archive a DM
--   useDeleteConversation         (line 301)  -> hide a DM (soft delete)
-- i.e. every DM-list management control on the Messages screen was a dead
-- button that fired a 500.
--
-- Column types are taken verbatim from the declaring migration or
-- db/schema.sql — no invented types. Every statement is idempotent
-- (IF NOT EXISTS / DO $$ guards) so this file is safe to re-run.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- 1. CONVERSATIONS — mute / pin / archive
--    Type source: db/migrations/20261220000000_wave2_alt_text_conversation_actions.sql
--    lines 26-28.
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- 2. CONVERSATION_PARTICIPANTS — per-user soft delete
--    Type source: db/migrations/20261220000000_wave2_alt_text_conversation_actions.sql
--    line 31.
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversation_participants_hidden
  ON public.conversation_participants(user_id, hidden_at);

-- ---------------------------------------------------------------------------
-- 3. LIVE_CHAT_MESSAGES — message kind ('chat' | 'like')
--    Type source: db/migrations/20261220000000_wave2_alt_text_conversation_actions.sql
--    lines 37-38. The CHECK is added separately because ADD CONSTRAINT has no
--    IF NOT EXISTS form.
-- ---------------------------------------------------------------------------
ALTER TABLE public.live_chat_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'chat';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.live_chat_messages'::regclass
      AND conname = 'live_chat_messages_message_type_check'
  ) THEN
    ALTER TABLE public.live_chat_messages
      ADD CONSTRAINT live_chat_messages_message_type_check
      CHECK (message_type IN ('chat', 'like'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_live_chat_messages_type
  ON public.live_chat_messages(live_id, message_type);

-- ---------------------------------------------------------------------------
-- 4. POSTS / REELS — content language
--    Type source: db/migrations/20261216091000_broadcast_channels.sql
--    lines 117 & 120 (plain TEXT, no default).
-- ---------------------------------------------------------------------------
ALTER TABLE public.posts   ADD COLUMN IF NOT EXISTS language TEXT;
ALTER TABLE public.reels   ADD COLUMN IF NOT EXISTS language TEXT;

-- ---------------------------------------------------------------------------
-- 5. PROFILES — translate toggles + restricted-account list
--    Type source: db/migrations/20261216090000_feature_batch_sync.sql
--    lines 294-296.
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS restricted_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS translate_posts BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS translate_dms BOOLEAN NOT NULL DEFAULT true;

-- ---------------------------------------------------------------------------
-- 6. COLLECTION_ITEMS — owner column (RLS scoping)
--    Type source: db/migrations/20261216090000_feature_batch_sync.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.collection_items
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 7. LIVE_ROOMS — guest count
--    Type source: db/migrations/20261216090000_feature_batch_sync.sql line 185.
-- ---------------------------------------------------------------------------
ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS guest_count INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 8. LIVE_TIPS — recipient (the creator receiving the tip)
--    Type source: db/migrations/20261216090000_feature_batch_sync.sql.
--    NOTE: live_tips already had a `recipient_id` FK in the schema; this is a
--    defensive ADD IF NOT EXISTS for databases that never received it.
-- ---------------------------------------------------------------------------
ALTER TABLE public.live_tips
  ADD COLUMN IF NOT EXISTS recipient_id UUID REFERENCES public.users(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 9. POST_COLLABORATORS — inviter
--    Type source: db/migrations/20261216090000_feature_batch_sync.sql.
--    The web app writes this column (src/components/post/CollabInviteDialog.tsx:72).
-- ---------------------------------------------------------------------------
ALTER TABLE public.post_collaborators
  ADD COLUMN IF NOT EXISTS inviter_id UUID REFERENCES public.users(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 10. FUNDRAISERS — cover image + updated_at
--     Type source: db/migrations/20261216090000_feature_batch_sync.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.fundraisers
  ADD COLUMN IF NOT EXISTS cover_image TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---------------------------------------------------------------------------
-- 11. FAMILY_LINKS — display name + teen account link
--     Type source: db/migrations/20261220010000_wave2_missing_tables.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.family_links
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS teen_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 12. MARKETPLACE_OFFERS — updated_at
--     Type source: db/migrations/20261220010000_wave2_missing_tables.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.marketplace_offers
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---------------------------------------------------------------------------
-- 13. CLOSE_FRIENDS — created_at
--     Type source: db/migrations/20261216090000_feature_batch_sync.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.close_friends
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---------------------------------------------------------------------------
-- 14. BLOCKED_USERS — user_id
--     Type source: db/migrations/20261216090000_feature_batch_sync.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.blocked_users
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 15. STORY_STICKERS — sticker kind
--     Type source: db/migrations/20261216090000_feature_batch_sync.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.story_stickers
  ADD COLUMN IF NOT EXISTS type TEXT;

-- ---------------------------------------------------------------------------
-- 16. MEDIA_KITS — surrogate id + cover image
--     Type source: db/migrations/20261216091000_broadcast_channels.sql (id)
--     and db/schema.sql (image_url TEXT NOT NULL). image_url is added as
--     NULLABLE here because the live table already holds rows created before
--     the column existed; a NOT NULL column with no default cannot be added
--     to a populated table without a backfill.
-- ---------------------------------------------------------------------------
ALTER TABLE public.media_kits
  ADD COLUMN IF NOT EXISTS image_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.media_kits'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.media_kits
      ADD CONSTRAINT media_kits_pkey PRIMARY KEY (user_id);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17. SAVED_REPLIES — text body
--     Type source: db/migrations/20261220010000_wave2_missing_tables.sql.
-- ---------------------------------------------------------------------------
ALTER TABLE public.saved_replies
  ADD COLUMN IF NOT EXISTS text TEXT;

-- ---------------------------------------------------------------------------
-- 18. HASHTAGS — `tag` column
--     db/schema.sql declares `tag`; the live table kept `name`. Rather than
--     renaming (which would break every existing query and index), add `tag`
--     as a generated alias so both spellings resolve, and keep `name` as the
--     canonical column. Generated columns are read-only and therefore cannot
--     be INSERTed into directly — so `tag` is a plain nullable TEXT column
--     that the server populates on write. Existing rows are backfilled.
-- ---------------------------------------------------------------------------
ALTER TABLE public.hashtags ADD COLUMN IF NOT EXISTS tag TEXT;

UPDATE public.hashtags SET tag = name WHERE tag IS NULL;

-- ---------------------------------------------------------------------------
-- 19. AVATARS — the table the web app reads for profile-photo variants.
--     The web app's `api.storage.from('avatars')` calls are STORAGE
--     bucket calls, not table calls (src/pages/Profile.tsx:226-236), so a
--     physical `avatars` table is NOT required for the avatar upload flow to
--     work. It is created here anyway so the schema matches db/schema.sql and
--     the generic /data/avatars route resolves instead of 404ing.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.avatars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_avatars_user ON public.avatars(user_id);

-- ---------------------------------------------------------------------------
-- 20. MISSING INDEXES (from the audit's "PARTIAL" migration rows)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_hashtags_tag        ON public.hashtags(tag);
CREATE INDEX IF NOT EXISTS idx_live_tips_live      ON public.live_tips(live_id);
CREATE INDEX IF NOT EXISTS idx_profile_mutes_muter ON public.profile_mutes(muter_id);
CREATE INDEX IF NOT EXISTS idx_profile_restricts_restricter ON public.profile_restricts(restricter_id);
CREATE INDEX IF NOT EXISTS idx_dm_folders_user     ON public.dm_folders(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_reply_to  ON public.messages(reply_to_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reels_remix_parent ON public.reels(remix_parent_id);
CREATE INDEX IF NOT EXISTS idx_bc_owner          ON public.broadcast_channels(owner_id);
CREATE INDEX IF NOT EXISTS idx_bcm_user          ON public.broadcast_channel_members(user_id);

-- ---------------------------------------------------------------------------
-- 21. RELOAD updated_at TRIGGERS for the tables that just gained updated_at.
--     The trigger function public.update_updated_at_column() already exists
--     (db/schema.sql). Recreating the triggers makes the new columns behave
--     like every other updated_at in the database.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['fundraisers', 'marketplace_offers'] LOOP
    IF EXISTS (SELECT 1 FROM pg_class WHERE relname = t AND relnamespace = 'public'::regnamespace) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_%1$s_updated_at ON public.%1$I', t);
      EXECUTE format(
        'CREATE TRIGGER trg_%1$s_updated_at BEFORE UPDATE ON public.%1$I
           FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t);
    END IF;
  END LOOP;
END $$;
