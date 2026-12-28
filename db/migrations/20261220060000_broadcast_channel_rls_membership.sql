-- ============================================================================
-- BROADCAST CHANNELS — MEMBERSHIP-AWARE RLS (2026-12-20)
--
-- THE BUG: the wave-2 reconciliation migration (20261220020000) installed
-- owner-scoped SELECT policies:
--
--   broadcast_channels_select        USING (owner_id = app_current_user_id())
--   broadcast_channel_members_select USING (user_id = app_current_user_id())
--   broadcast_messages_select        USING (sender_id = app_current_user_id())
--   broadcast_reactions_select       USING (user_id = app_current_user_id())
--   broadcast_poll_votes_select      USING (user_id = app_current_user_id())
--
-- The server reads these tables inside withUser(), so RLS applies. The result
-- is that a NON-OWNER can never see a channel, even after joining it:
--
--   GET  /broadcast-channels/discover          -> 200 []   (outer scan is
--                                                 owner-only, so nothing is ever
--                                                 visible to a non-owner)
--   POST /broadcast-channels/:id/join          -> 404 "Channel not found"
--                                                 (features.ts selects the row;
--                                                 RLS hides it)
--   GET  /broadcast-channels/:id               -> 404 for a member
--   GET  /broadcast-channels/:id/messages      -> 200 [] for members (the
--                                                 sender_id policy hides the
--                                                 owner's messages)
--
-- FIX: visibility is granted by MEMBERSHIP, not ownership. The predicates live
-- in a SECURITY DEFINER helper so the policies never subquery each other —
-- a plain cross-table policy is what caused the `infinite recursion detected
-- in policy for relation collections` incident on this database. The helper
-- runs as `postgres` (the table owner, which bypasses RLS) so its internal
-- lookups are not re-filtered by the very policies it is called from.
--
-- Verified against live information_schema:
--   broadcast_channel_members: channel_id, user_id  (plus id, role, joined_at)
--   broadcast_channels:        id, owner_id
--   broadcast_messages:        channel_id, sender_id
--   broadcast_reactions:       user_id, message_id (-> broadcast_messages.id)
--   broadcast_poll_votes:      user_id, message_id (-> broadcast_messages.id)
--
-- Tables are owned by `postgres`; the policies apply TO `mxinsta` (the app's
-- DB role, a non-superuser). The helper is therefore owned by postgres.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- 1. Membership predicate as a SECURITY DEFINER helper (recursion-safe).
--    Owner = postgres so the lookups inside bypass RLS.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_broadcast_channel_member(
  p_channel_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT p_user_id IS NOT NULL
     AND (
       EXISTS (
         SELECT 1 FROM public.broadcast_channel_members m
          WHERE m.channel_id = p_channel_id
            AND m.user_id = p_user_id
       )
       OR EXISTS (
         SELECT 1 FROM public.broadcast_channels c
          WHERE c.id = p_channel_id
            AND c.owner_id = p_user_id
       )
     );
$$;

ALTER FUNCTION public.is_broadcast_channel_member(uuid, uuid) OWNER TO postgres;

-- ---------------------------------------------------------------------------
-- 2. Membership of a message's channel — used by reactions / poll votes,
--    which reference message_id rather than channel_id directly.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_broadcast_message_member(
  p_message_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT p_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.broadcast_messages bm
         JOIN public.broadcast_channel_members m
           ON m.channel_id = bm.channel_id AND m.user_id = p_user_id
        WHERE bm.id = p_message_id
     );
$$;

ALTER FUNCTION public.is_broadcast_message_member(uuid, uuid) OWNER TO postgres;

-- ---------------------------------------------------------------------------
-- 3. Replace the SELECT policies with membership-aware ones.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS broadcast_channels_select ON public.broadcast_channels;
CREATE POLICY broadcast_channels_select ON public.broadcast_channels
  FOR SELECT TO mxinsta
  USING (
    -- Public channels are discoverable/joinable by anyone; private channels
    -- are visible only to members (and the owner).
    is_private IS NOT TRUE
    OR public.is_broadcast_channel_member(id, public.app_current_user_id())
  );

DROP POLICY IF EXISTS broadcast_channel_members_select ON public.broadcast_channel_members;
CREATE POLICY broadcast_channel_members_select ON public.broadcast_channel_members
  FOR SELECT TO mxinsta
  USING (
    user_id = public.app_current_user_id()
    OR public.is_broadcast_channel_member(channel_id, public.app_current_user_id())
  );

DROP POLICY IF EXISTS broadcast_messages_select ON public.broadcast_messages;
CREATE POLICY broadcast_messages_select ON public.broadcast_messages
  FOR SELECT TO mxinsta
  USING (public.is_broadcast_channel_member(channel_id, public.app_current_user_id()));

DROP POLICY IF EXISTS broadcast_reactions_select ON public.broadcast_reactions;
CREATE POLICY broadcast_reactions_select ON public.broadcast_reactions
  FOR SELECT TO mxinsta
  USING (public.is_broadcast_message_member(message_id, public.app_current_user_id()));

DROP POLICY IF EXISTS broadcast_poll_votes_select ON public.broadcast_poll_votes;
CREATE POLICY broadcast_poll_votes_select ON public.broadcast_poll_votes
  FOR SELECT TO mxinsta
  USING (public.is_broadcast_message_member(message_id, public.app_current_user_id()));

-- ---------------------------------------------------------------------------
-- 4. `broadcast_channel_posts` (a legacy parallel table with two overlapping
--    ALL policies) — make its SELECT membership-aware too, otherwise a member
--    sees only their own posts there. INSERT/UPDATE stay sender-scoped.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS bcp_read ON public.broadcast_channel_posts;
CREATE POLICY bcp_read ON public.broadcast_channel_posts
  FOR SELECT TO mxinsta
  USING (public.is_broadcast_channel_member(channel_id, public.app_current_user_id()));
