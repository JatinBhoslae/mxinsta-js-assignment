-- ============================================================================
-- USER EVENTS PIPELINE + FUNNEL/RETENTION ANALYTICS (2026-12-21)
--
-- Gap: engagement was only likes/comments/saves + screen-time; there was no
-- general behavioral event pipeline. This migration adds:
--
--   * public.user_events — append-only behavioral event log
--     (app_open, screen_view, post_view, like, comment, follow, search,
--      share, live_watch, checkout_start, checkout_complete, ...).
--     Indexed (user_id, event_type, created_at) — the shape every query below
--     uses (cohort scoping, per-user timelines, funnel stage filters).
--
--   * public.user_event_retention(p_cohort_event, p_event_type, p_max_day,
--     p_start_date) — day-N retention cohorts. Users are grouped by the day
--     they FIRST fired `p_cohort_event` (signup-day if p_cohort_event is
--     NULL/absent), then the share of that cohort with any `p_event_type`
--     event on exactly day N (0..p_max_day) after their first day is
--     returned. SECURITY DEFINER so the analytics route (plain pool, no GUC)
--     can read the RLS-protected table; reads only, no writes.
--
--   * public.user_event_funnel(p_steps, p_since, p_limit) — a simple funnel
--     given an ORDERED array of event types. For each step we count DISTINCT
--     users who fired that event at-or-after the first occurrence of the
--     previous step, so the result is a strictly monotonic (non-increasing)
--     conversion path with per-step conversion rates. SECURITY DEFINER,
--     read-only.
--
-- RLS: users insert their own events (user_id = app_current_user_id()) and
-- read their own; admins (user_roles 'admin') read all. There is deliberately
-- no UPDATE/DELETE policy — the log is append-only for clients; admin
-- analytics goes through the SECURITY DEFINER functions. Server-side
-- ingestion runs inside withUser() so the GUC identity satisfies the INSERT
-- policy (same posture as broadcast_channels and friends).
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- 1. user_events table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  props JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Primary analytics index: (user_id, event_type, created_at) serves cohort
-- scoping, per-user event timelines, and funnel membership filters.
CREATE INDEX IF NOT EXISTS idx_user_events_user_type_created
  ON public.user_events (user_id, event_type, created_at);

-- Cohort-wide scans (retention/funnel across all users) still need a
-- time-bounded entry point.
CREATE INDEX IF NOT EXISTS idx_user_events_created
  ON public.user_events (created_at);

-- ---------------------------------------------------------------------------
-- 2. RLS — insert your own, read your own, admins read all
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_events_insert_own ON public.user_events;
CREATE POLICY user_events_insert_own ON public.user_events
  FOR INSERT TO public
  WITH CHECK (user_id = app_current_user_id());

DROP POLICY IF EXISTS user_events_select_own ON public.user_events;
CREATE POLICY user_events_select_own ON public.user_events
  FOR SELECT TO public
  USING (
    user_id = app_current_user_id()
    OR has_role(app_current_user_id(), 'admin')
  );

-- ---------------------------------------------------------------------------
-- 3. user_event_retention() — day-N retention cohorts
--
--   p_cohort_event : event defining each user's cohort day (their FIRST
--                    firing). Pass NULL (or an event nobody fired) to fall
--                    back to the users.created_at signup day.
--   p_event_type   : event whose re-appearance defines "retained".
--   p_max_day      : how many days after day 0 to compute (default 30).
--   p_start_date   : only consider cohorts whose day 0 >= this date
--                    (optional windowing).
--
-- Returns one row per (cohort_date, day_n):
--   cohort_date   date          first-activity day of the cohort
--   day_n         integer       days since cohort day (0 = same day)
--   cohort_size   bigint        users in the cohort
--   retained      bigint        distinct users with p_event_type on day_n
--   retention     numeric       retained / cohort_size (0..1)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_event_retention(
  p_cohort_event TEXT,
  p_event_type TEXT,
  p_max_day INTEGER DEFAULT 30,
  p_start_date DATE DEFAULT NULL
)
RETURNS TABLE (
  cohort_date DATE,
  day_n INTEGER,
  cohort_size BIGINT,
  retained BIGINT,
  retention NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
WITH first_seen AS (
  SELECT e.user_id, min((e.created_at AT TIME ZONE 'UTC')::date) AS d0
    FROM public.user_events e
   WHERE p_cohort_event IS NULL
      OR e.event_type = p_cohort_event
   GROUP BY e.user_id
),
cohort AS (
  SELECT f.user_id,
         COALESCE(f.d0, (u.created_at AT TIME ZONE 'UTC')::date) AS d0
    FROM first_seen f
    JOIN public.users u ON u.id = f.user_id
   WHERE (p_start_date IS NULL
          OR COALESCE(f.d0, (u.created_at AT TIME ZONE 'UTC')::date) >= p_start_date)
  UNION
  -- Users with no cohort event at all: signup-day fallback cohort.
  SELECT u.id, (u.created_at AT TIME ZONE 'UTC')::date
    FROM public.users u
   WHERE p_cohort_event IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM first_seen f WHERE f.user_id = u.id)
     AND (p_start_date IS NULL
          OR (u.created_at AT TIME ZONE 'UTC')::date >= p_start_date)
),
cohort_sizes AS (
  SELECT d0, count(*)::BIGINT AS cohort_size FROM cohort GROUP BY d0
),
activity AS (
  SELECT DISTINCT c.d0,
         (e.created_at AT TIME ZONE 'UTC')::date AS event_day
    FROM cohort c
    JOIN public.user_events e
      ON e.user_id = c.user_id
   WHERE e.event_type = p_event_type
),
days AS (
  SELECT c.d0, cs.cohort_size, g.n AS day_n
    FROM cohort c
    JOIN cohort_sizes cs ON cs.d0 = c.d0
    CROSS JOIN LATERAL generate_series(0, GREATEST(p_max_day, 0)) AS g(n)
)
SELECT d.d0                                   AS cohort_date,
       d.day_n                                AS day_n,
       d.cohort_size                          AS cohort_size,
       (SELECT count(*)
          FROM activity a
         WHERE a.d0 = d.d0
           AND a.event_day = d.d0 + d.day_n)::BIGINT AS retained,
       round(
         (SELECT count(*)
            FROM activity a
           WHERE a.d0 = d.d0
             AND a.event_day = d.d0 + d.day_n)::numeric
         / GREATEST(d.cohort_size, 1), 4)      AS retention
  FROM days d
 ORDER BY d.d0, d.day_n;
$$;

-- ---------------------------------------------------------------------------
-- 4. user_event_funnel() — ordered event-type funnel
--
--   p_steps : ordered array of event types, e.g.
--             '{app_open,post_view,like,checkout_start,checkout_complete}'.
--   p_since : only count events at/after this timestamp (optional).
--   p_limit : cap distinct users considered (top-N by earliest step event,
--             keeps big funnels cheap; default 5000).
--
-- Semantics: step 1 counts distinct users who fired step 1 at all. Step k>1
-- counts distinct users who fired step 1, then step 2, ..., then step k in
-- that chronological order (each step's timestamp >= the previous step's for
-- the same user). Returns:
--   step_index  integer   1-based position in p_steps
--   event_type  text      the step's event type
--   users       bigint    users who reached this step
--   conversion  numeric   users(step) / users(step 1)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_event_funnel(
  p_steps TEXT[],
  p_since TIMESTAMPTZ DEFAULT NULL,
  p_limit INTEGER DEFAULT 5000
)
RETURNS TABLE (
  step_index INTEGER,
  event_type TEXT,
  users BIGINT,
  conversion NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
WITH steps AS (
  SELECT ordinality AS idx, evt
    FROM unnest(p_steps) WITH ORDINALITY AS t(evt, ordinality)
),
first_events AS (
  -- Earliest in-window timestamp per (user, step event).
  SELECT e.user_id, s.idx, s.evt, min(e.created_at) AS ts
    FROM steps s
    JOIN public.user_events e ON e.event_type = s.evt
   WHERE (p_since IS NULL OR e.created_at >= p_since)
   GROUP BY e.user_id, s.idx, s.evt
),
capped AS (
  -- Cap the cohort at p_limit users (by earliest first-step activity) so the
  -- per-step sequential checks stay bounded.
  SELECT fe.*
    FROM first_events fe
    JOIN (SELECT user_id
            FROM first_events
           ORDER BY user_id, ts
           LIMIT GREATEST(p_limit, 1)) c ON c.user_id = fe.user_id
),
reached AS (
  -- Step 1: everyone with a first step. Step k: users whose step-k ts >=
  -- their max ts across steps 1..k-1 (chronological ordering).
  SELECT 1 AS idx, c.user_id
    FROM capped c WHERE c.idx = 1
  UNION ALL
  SELECT cur.idx, cur.user_id
    FROM capped cur
    JOIN capped prev
      ON prev.user_id = cur.user_id
     AND prev.idx < cur.idx
   WHERE cur.ts >= prev.ts
   GROUP BY cur.idx, cur.user_id
   HAVING count(*) = (SELECT max(idx) FROM capped x WHERE x.user_id = cur.user_id AND x.idx < cur.idx)
),
counts AS (
  SELECT idx, count(DISTINCT user_id)::BIGINT AS users FROM reached GROUP BY idx
),
totals AS (
  SELECT max(users) AS first_users FROM counts WHERE idx = 1
)
SELECT s.idx                                AS step_index,
       s.evt                                AS event_type,
       COALESCE(c.users, 0)::BIGINT         AS users,
       round(COALESCE(c.users, 0)::numeric / GREATEST(t.first_users, 1), 4) AS conversion
  FROM steps s
  LEFT JOIN counts c ON c.idx = s.idx
  CROSS JOIN totals t
 ORDER BY s.idx;
$$;