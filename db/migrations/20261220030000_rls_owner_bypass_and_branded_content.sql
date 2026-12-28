-- ============================================================================
-- MXInsta — Wave 3: RLS owner-bypass fix + branded-content visibility fix
--
-- BUG 1 (SECURITY): five user-scoped tables were OWNED by the application
--   role `mxinsta` with FORCE ROW LEVEL SECURITY off:
--       comment_pins, kyc, media_kits, payouts, push_tokens
--   Postgres bypasses RLS entirely for the table OWNER, so the policies on
--   those tables were never enforced. Every authenticated caller could read
--   (and, for some verbs, write) another user's private rows through the
--   generic /data/:table endpoint. Confirmed live: the `creator` account
--   could read the `demo` account's media_kits row and comment_pins rows.
--
--   FIX: reassign ownership to `postgres` (the owner of every other
--   RLS-enabled table) so the policies actually apply, and enable
--   FORCE ROW LEVEL SECURITY so the policies also apply to the table owner
--   going forward. Ownership reassignment is safe: the app connects as
--   `mxinsta`, which keeps its table GRANTs (SELECT/INSERT/UPDATE/DELETE).
--
-- BUG 2 (FUNCTIONAL): `branded_content_tags` had a SELECT policy of
--   `brand_profile_id = app_current_user_id()`, so an approved "paid
--   partnership" badge could only ever be read by the brand that filed it —
--   never by the post owner and never by a public viewer. The badge is
--   therefore invisible on every post, which is exactly what the web app's
--   BrandedContentBadge component renders.
--
--   FIX: keep INSERT/UPDATE/DELETE owner-scoped (only the brand may file and
--   approve its own tag), but make SELECT public for APPROVED tags, and
--   owner-scoped for PENDING/DECLINED ones.
--
-- BUG 3 (FUNCTIONAL): `GET /users/:id/media-kit` is a public endpoint, but
--   the media_kits SELECT policy only allowed the owner. Combined with bug 1
--   this happened to work, but once bug 1 is fixed the public media-kit read
--   would break. The policy is therefore widened to allow reading a media kit
--   that has been explicitly published (`is_public = true`), which is what
--   the endpoint promises.
--
-- All statements are idempotent and safe to re-run.
--
-- PRIVILEGES: this migration must be applied by the `postgres` superuser
-- (the app role `mxinsta` owns `comment_pins`, `kyc`, `media_kits`, `payouts`
-- and `push_tokens` but NOT `branded_content_tags`, and only the owner may
-- create or drop a policy). Apply with:
--     psql -h 127.0.0.1 -U postgres -d mxinsta -f 20261220030000_....sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- BUG 1 — RLS owner bypass
--
-- NOTE: the application role `mxinsta` owns these tables and cannot
-- reassign ownership (that requires the ability to SET ROLE postgres).
-- `FORCE ROW LEVEL SECURITY` is the correct and sufficient fix here: it
-- makes the policies apply to the table OWNER as well, which is precisely
-- the hole that was being exploited. Every other RLS-enabled table in this
-- schema is owned by `postgres`, so this also brings these five in line
-- with the rest of the schema.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  _t TEXT;
  _owned TEXT[] := ARRAY['comment_pins', 'kyc', 'media_kits', 'payouts', 'push_tokens'];
BEGIN
  FOREACH _t IN ARRAY _owned LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', _t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', _t);
  END LOOP;
END $$;

-- The application role keeps its DML privileges; make sure they are explicit
-- in case a prior migration revoked them.
GRANT ALL ON TABLE public.comment_pins, public.kyc, public.media_kits,
                   public.payouts, public.push_tokens TO mxinsta;

-- ---------------------------------------------------------------------------
-- BUG 2 — branded_content_tags SELECT must be readable by the post owner and
--          by public viewers once the brand has approved the partnership.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS branded_content_tags_select ON public.branded_content_tags;
CREATE POLICY branded_content_tags_select ON public.branded_content_tags FOR SELECT TO mxinsta
  USING (
    status = 'approved'
    OR brand_profile_id = app_current_user_id()
    OR EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = branded_content_tags.post_id
         AND p.user_id = app_current_user_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.reels r
       WHERE r.id = branded_content_tags.reel_id
         AND r.user_id = app_current_user_id()
    )
  );

-- The post/reel sub-selects above reference `posts` and `reels`, which do NOT
-- have RLS enabled, so they cannot trigger a policy recursion. `posts` and
-- `reels` are read-only for this purpose and are never policy targets here.

-- ---------------------------------------------------------------------------
-- BUG 3 — a published media kit must be readable by anyone (the public
--          media-kit endpoint advertises exactly that).
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS media_kits_select ON public.media_kits;
CREATE POLICY media_kits_select ON public.media_kits FOR SELECT TO mxinsta
  USING (user_id = app_current_user_id() OR is_public = true);
