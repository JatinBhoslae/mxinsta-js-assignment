-- 20261221110000_promotion_targeting_enforcement.sql
--
-- Problem: `promotions.target_audience` was written by the advertiser client
-- (PromotionModal stores { type, ageRange }) but never read by anything — no
-- SQL, no RLS policy, and no server route referenced it. A promotion targeted at
-- "ages 60-65" was therefore served to every viewer in the feed, including
-- accounts with no date of birth on file.
--
-- Fix: the four `promotion_target_*` helpers below are the single source of truth
-- for reading a stored audience, and `promotion_matches_targeting` decides
-- "does this viewer get this ad?". The server calls them from the feed's ad query
-- (server/src/utils/adTargeting.ts builds the predicate), so the narrowing happens
-- INSIDE the query: one extra WHERE clause over rows already being fetched. No
-- extra round trip, no N+1, no change to the response shape.
--
-- The helpers parse the audience per row in SQL rather than in TypeScript because
-- a single feed request carries MANY promotions with DIFFERENT audiences, and the
-- server must not issue one query per promotion.
--
-- Rules (every stored audience key must be satisfied — AND semantics):
--   type = 'followers'  → viewer follows the promotion's creator.
--   type = 'all' / 'similar' → no audience-type gate ('similar' is a lookalike
--                          expansion of 'followers'; nothing stored scores it).
--   ageRange present    → viewer age, derived from the viewer's date of birth,
--                          must fall inside the band. NO stored DOB ⇒ EXCLUDED,
--                          because an unknown age cannot be proven to be in range.
--   location/city/region/country present → matched case-insensitively against the
--                          viewer's city (the only geo field profiles carries).
--   Any constraint we cannot evaluate ⇒ the ad matches nobody (never over-serve).
--
-- Idempotent: CREATE OR REPLACE FUNCTION / CREATE INDEX IF NOT EXISTS.

-- ---------------------------------------------------------------------------
-- Audience readers (per row, pure JSONB → scalar)
-- ---------------------------------------------------------------------------

/** Inclusive lower age bound from `ageRange`, or NULL when not age-targeted. */
CREATE OR REPLACE FUNCTION public.promotion_target_age_min(p_target_audience JSONB)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CASE
    WHEN jsonb_typeof(p_target_audience -> 'ageRange') = 'array'
      THEN (
        SELECT min((e #>> '{}')::numeric)::int FROM jsonb_array_elements(p_target_audience -> 'ageRange') e
         WHERE jsonb_typeof(e) = 'number' AND (e #>> '{}')::numeric BETWEEN 0 AND 130
      )
    WHEN jsonb_typeof(p_target_audience -> 'ageRange') = 'object'
      THEN (
        SELECT min((e #>> '{}')::numeric)::int FROM jsonb_array_elements(
          CASE WHEN p_target_audience -> 'ageRange' ->> 'min' IS NOT NULL
               THEN jsonb_build_array(p_target_audience -> 'ageRange' -> 'min') ELSE '[]'::jsonb END
          || CASE WHEN p_target_audience -> 'ageRange' ->> 'max' IS NOT NULL
               THEN jsonb_build_array(p_target_audience -> 'ageRange' -> 'max') ELSE '[]'::jsonb END
        ) e
         WHERE jsonb_typeof(e) = 'number' AND (e #>> '{}')::numeric BETWEEN 0 AND 130
      )
    ELSE NULL
  END
  $fn$;

/** Inclusive upper age bound from `ageRange`, or NULL when not age-targeted. */
CREATE OR REPLACE FUNCTION public.promotion_target_age_max(p_target_audience JSONB)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CASE
    WHEN jsonb_typeof(p_target_audience -> 'ageRange') = 'array'
      THEN (
        SELECT max((e #>> '{}')::numeric)::int FROM jsonb_array_elements(p_target_audience -> 'ageRange') e
         WHERE jsonb_typeof(e) = 'number' AND (e #>> '{}')::numeric BETWEEN 0 AND 130
      )
    WHEN jsonb_typeof(p_target_audience -> 'ageRange') = 'object'
      THEN (
        SELECT max((e #>> '{}')::numeric)::int FROM jsonb_array_elements(
          CASE WHEN p_target_audience -> 'ageRange' ->> 'min' IS NOT NULL
               THEN jsonb_build_array(p_target_audience -> 'ageRange' -> 'min') ELSE '[]'::jsonb END
          || CASE WHEN p_target_audience -> 'ageRange' ->> 'max' IS NOT NULL
               THEN jsonb_build_array(p_target_audience -> 'ageRange' -> 'max') ELSE '[]'::jsonb END
        ) e
         WHERE jsonb_typeof(e) = 'number' AND (e #>> '{}')::numeric BETWEEN 0 AND 130
      )
    ELSE NULL
  END
  $fn$;

/** True when the audience is `type = 'followers'` (viewer must follow the creator). */
CREATE OR REPLACE FUNCTION public.promotion_target_requires_follow(p_target_audience JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT COALESCE(lower(p_target_audience ->> 'type') = 'followers', FALSE)
  $fn$;

/**
 * Location constraint from the audience, or NULL when unconstrained.
 * `country` has no backing column on profiles, so it deliberately yields no
 * matchable value — combined with `promotion_target_unsupported` that means the
 * ad matches nobody instead of everybody.
 */
CREATE OR REPLACE FUNCTION public.promotion_target_location(p_target_audience JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT NULLIF(btrim(COALESCE(
    p_target_audience ->> 'location',
    p_target_audience ->> 'city',
    p_target_audience ->> 'region'
  )), '')
  $fn$;

/**
 * True when the audience names a constraint this evaluator cannot honour, so the
 * promotion must be served to NOBODY rather than to everyone:
 *   - an audience `type` we don't model (e.g. `automatic`, `custom_audience`),
 *   - `type = 'local'` with no stored geo value,
 *   - an `interest` / `interests` key (no backing profile field),
 *   - a `country` value (profiles has no country column).
 */
CREATE OR REPLACE FUNCTION public.promotion_target_unsupported(p_target_audience JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT COALESCE(
    -- unknown audience type
    (
      jsonb_typeof(p_target_audience -> 'type') = 'string'
      AND lower(p_target_audience ->> 'type') NOT IN ('all', 'similar', 'followers', 'local')
    )
    -- 'local' with nothing to match against
    OR (
      lower(COALESCE(p_target_audience ->> 'type', '')) = 'local'
      AND NULLIF(btrim(COALESCE(
            p_target_audience ->> 'location',
            p_target_audience ->> 'city',
            p_target_audience ->> 'region'
          )), '') IS NULL
    )
    -- interests: no profile field backs them
    OR p_target_audience ? 'interest'
    OR p_target_audience ? 'interests'
    -- country: profiles has no country column
    OR (p_target_audience ? 'country' AND NULLIF(btrim(p_target_audience ->> 'country'), '') IS NOT NULL)
    -- an empty location/city/region value can't be matched either
    OR (p_target_audience ? 'location' AND NULLIF(btrim(COALESCE(p_target_audience ->> 'location', '')), '') IS NULL)
    OR (p_target_audience ? 'city' AND NULLIF(btrim(COALESCE(p_target_audience ->> 'city', '')), '') IS NULL)
    OR (p_target_audience ? 'region' AND NULLIF(btrim(COALESCE(p_target_audience ->> 'region', '')), '') IS NULL)
  , FALSE)
  $fn$;

-- ---------------------------------------------------------------------------
-- The matcher
-- ---------------------------------------------------------------------------

/**
 * Does this viewer match this promotion's audience?
 *
 * `p_creator_id` is `promotions.user_id` (the advertiser). `p_viewer_*` are the
 * caller's facts, resolved ONCE per request by the server (resolveViewerFacts in
 * data.ts) and passed as bound parameters, so this function does no per-row
 * lookup of its own.
 */
CREATE OR REPLACE FUNCTION public.promotion_matches_targeting(
  p_target_audience JSONB,
  p_creator_id      UUID,
  p_viewer_id       UUID,
  p_viewer_dob      DATE,
  p_viewer_city     TEXT,
  p_age_min         INTEGER,
  p_age_max         INTEGER,
  p_requires_follow BOOLEAN,
  p_location        TEXT,
  p_unsupported     BOOLEAN
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $fn$
  SELECT
    -- 1. A constraint we cannot evaluate matches nobody (never over-serve).
    NOT COALESCE(p_unsupported, FALSE)

    -- 2. Age band: the viewer must have a DOB, and their age must sit inside it.
    --    A missing DOB is a non-match, never a pass.
    AND (
      (p_age_min IS NULL AND p_age_max IS NULL)
      OR (
        p_viewer_dob IS NOT NULL
        AND (p_age_min IS NULL OR date_part('year', age(current_date, p_viewer_dob)) >= p_age_min)
        AND (p_age_max IS NULL OR date_part('year', age(current_date, p_viewer_dob)) <= p_age_max)
      )
    )

    -- 3. Followers-only audience: the viewer must follow the promotion's creator.
    --    An anonymous caller (p_viewer_id NULL) never matches.
    AND (
      NOT COALESCE(p_requires_follow, FALSE)
      OR (
        p_creator_id IS NOT NULL
        AND p_viewer_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.follows f
           WHERE f.follower_id = p_viewer_id
             AND f.following_id = p_creator_id
        )
      )
    )

    -- 4. Location audience: the stored city must match the viewer's profile city.
    AND (
      p_location IS NULL OR p_location = ''
      OR (
        p_viewer_city IS NOT NULL
        AND lower(p_viewer_city) = lower(p_location)
      )
    )
  $fn$;

COMMENT ON FUNCTION public.promotion_matches_targeting(JSONB, UUID, UUID, DATE, TEXT, INTEGER, INTEGER, BOOLEAN, TEXT, BOOLEAN) IS
  'Ad targeting: true when the viewer matches the promotion audience. A missing DOB never matches an age-targeted ad; unmatchable constraints match nobody.';

-- Feed ad queries filter promotions by status before targeting; this partial
-- index keeps that pre-filter cheap as the promotions table grows.
CREATE INDEX IF NOT EXISTS idx_promotions_active_feed
  ON public.promotions (created_at DESC)
  WHERE status = 'active' AND is_paused = FALSE AND end_date IS NOT NULL;