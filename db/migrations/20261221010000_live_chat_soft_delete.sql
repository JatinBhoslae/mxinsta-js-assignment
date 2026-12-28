-- ============================================================================
-- LIVE CHAT SOFT DELETE (2026-12-21)
--
-- Defect fix: host moderation of live_chat_messages in demo mode.
--
-- live_chat_messages carries the demo_guard_no_delete trigger, which RAISES on
-- any DELETE while app_settings.demo_mode = true (prod runs with demo_mode =
-- true). The generic DELETE path in server/src/routes/data.ts therefore cannot
-- hard-delete chat rows in demo mode — for anyone, host or sender.
--
-- Design around the guard (do not fight it): the server checks demo mode
-- FIRST and, when on, moderates via UPDATE live_chat_messages SET
-- deleted_at = now() instead of DELETE. This migration adds the column that
-- makes that possible:
--   * live_chat_messages.deleted_at TIMESTAMPTZ (NULL = visible).
--   * A partial index so chat-history reads stay cheap and exclude the
--     soft-deleted rows.
--
-- Demo mode is a demo-environment property; it is not expected to flip on a
-- database that already holds real moderated chat. When demo mode is off the
-- server hard-deletes as before and deleted_at stays NULL for all rows.
--
-- Nothing existing is dropped; the column is additive and old rows stay NULL.
-- ============================================================================
SET search_path = public;

ALTER TABLE public.live_chat_messages
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Chat-history reads (server route + clients) filter deleted_at IS NULL;
-- the partial index keeps the moderation path index-supported.
CREATE INDEX IF NOT EXISTS idx_live_chat_messages_visible
  ON public.live_chat_messages (live_id, created_at)
  WHERE deleted_at IS NULL;