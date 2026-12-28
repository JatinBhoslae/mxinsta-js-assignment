-- ============================================================================
-- WAVE 2 FEATURE SYNC: columns required by web features that were missing
-- from db/schema.sql / migrations. Additive only — every statement is
-- idempotent and safe to re-run.
--
--  * posts.alt_text — accessibility alt text per post (web Create flow +
--    PostCard badge; mirrors the mobile app's usePostAltText which reads
--    posts.alt_text).
--  * conversations.is_muted / is_pinned / is_archived — per-user conversation
--    actions (mute / pin / archive) in the Messages list. These are
--    participant-level preferences; the server keeps them as columns on
--    conversations (single-user demo semantics — good enough for parity).
--  * conversation_participants.hidden_at — soft per-user "delete" of a
--    conversation: hides it from that user's list without deleting messages
--    for the other participant.
--  * live_chat_messages.message_type — 'chat' (default) or 'like'; 'like'
--    rows drive floating-heart events in the live viewer (item #8) and are
--    filtered out of the visible chat list client-side.
-- ============================================================================
SET search_path = public;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS alt_text TEXT;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversations_participants_hidden
  ON public.conversation_participants(user_id, hidden_at);

ALTER TABLE public.live_chat_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'chat'
  CHECK (message_type IN ('chat', 'like'));

CREATE INDEX IF NOT EXISTS idx_live_chat_messages_type
  ON public.live_chat_messages(live_id, message_type);

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;