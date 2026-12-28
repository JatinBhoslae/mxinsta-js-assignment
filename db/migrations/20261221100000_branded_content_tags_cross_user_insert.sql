-- MXInsta — DEFECT 1 (P1): allow cross-user branded-content tagging.
--
-- The INSERT policy on branded_content_tags required
--   brand_profile_id = app_current_user_id()
-- which made it impossible for a creator to tag ANOTHER user's brand profile —
-- the only real-world use case (creator tags the brand they partnered with).
--
-- Fix: allow the insert when EITHER
--   (a) the actor is the brand owner, OR
--   (b) the tagged post/reel belongs to the actor (post/reel owner), OR
--   (c) the actor's profile row matches the brand_profile_id.
-- Note: brand_profile_id references users(id) (not profiles.id), so clause (c)
-- keeps users.id semantics while profiles.id joins are still checked for
-- compatibility with profile-keyed brand references.
--
-- Applied directly to prod mxinsta on 2026-12-21.

BEGIN;

DROP POLICY IF EXISTS branded_content_tags_insert ON public.branded_content_tags;

CREATE POLICY branded_content_tags_insert ON public.branded_content_tags
  FOR INSERT TO mxinsta
  WITH CHECK (
       brand_profile_id = app_current_user_id()
    OR EXISTS (
         SELECT 1 FROM public.profiles p
          WHERE p.user_id = app_current_user_id()
            AND p.id = branded_content_tags.brand_profile_id
       )
    OR EXISTS (
         SELECT 1 FROM public.posts po
          WHERE po.id = branded_content_tags.post_id
            AND po.user_id = app_current_user_id()
       )
    OR EXISTS (
         SELECT 1 FROM public.reels re
          WHERE re.id = branded_content_tags.reel_id
            AND re.user_id = app_current_user_id()
       )
  );

COMMIT;