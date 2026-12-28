-- 20261221093000_analytics_age_bands_scoping.sql
-- BUG: analytics_age_bands(p_user_id) never used its p_user_id argument.
--
-- The SECURITY DEFINER body computed age bands over EVERY follower row in
-- `follows` (no following_id filter), so GET /data/analytics/demographics
-- returned the same platform-wide age distribution to every creator — both
-- wrong and a cross-user leak of profile_private-derived aggregates.
--
-- analytics_gender_split(p_user_id) in the same family does filter correctly;
-- this brings age bands in line. The explicit `WHERE b.band <> 'Unknown'` is
-- intentional and kept: bands with no DOB are omitted rather than surfaced as
-- an 'Unknown' bucket, so the UI's "No data yet" empty state is honest.
--
-- Idempotent: CREATE OR REPLACE.

CREATE OR REPLACE FUNCTION public.analytics_age_bands(p_user_id uuid)
RETURNS TABLE(band text, cnt bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT b.band, count(*) AS cnt
  FROM follows f
  JOIN profiles pr ON pr.user_id = f.follower_id
  JOIN profile_private pp ON pp.user_id = f.follower_id
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN public.profile_age_years(pp.date_of_birth) BETWEEN 13 AND 17 THEN '13-17'
      WHEN public.profile_age_years(pp.date_of_birth) BETWEEN 18 AND 24 THEN '18-24'
      WHEN public.profile_age_years(pp.date_of_birth) BETWEEN 25 AND 34 THEN '25-34'
      WHEN public.profile_age_years(pp.date_of_birth) BETWEEN 35 AND 44 THEN '35-44'
      WHEN public.profile_age_years(pp.date_of_birth) BETWEEN 45 AND 54 THEN '45-54'
      WHEN public.profile_age_years(pp.date_of_birth) >= 55 THEN '55+'
      ELSE 'Unknown'
    END AS band
  ) b
  WHERE f.following_id = p_user_id   -- owner scope (was missing)
    AND b.band <> 'Unknown'
  GROUP BY b.band
  ORDER BY cnt DESC;
$function$;