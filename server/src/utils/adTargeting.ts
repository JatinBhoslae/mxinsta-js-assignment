/**
 * Ad targeting enforcement (server-side).
 *
 * `promotions.target_audience` is free-form JSONB written by the advertiser
 * client (PromotionModal stores `{ type, ageRange }`; AdCard reads `ctaLabel` /
 * `ctaUrl` out of the same object). Nothing ever read it: a promotion targeted at
 * "ages 60-65" went to every viewer in the feed, including accounts with no date
 * of birth on file.
 *
 * This module is the server half of the fix. It emits the WHERE-clause expression
 * backed by `public.promotion_matches_targeting` (see
 * db/migrations/20261221110000_promotion_targeting_enforcement.sql), so the
 * narrowing happens INSIDE the ad query — one extra predicate over rows the query
 * already fetches. No extra round trip, no N+1, no response-shape change.
 *
 * Per-row audience parsing lives in SQL (`promotion_target_*` helpers) because a
 * single feed request carries MANY promotions with DIFFERENT audiences; only the
 * viewer's own facts (DOB, city, id) are bound as parameters, once per request.
 *
 * Matching rules (every stored audience key must be satisfied — AND semantics):
 *   - `type: 'followers'` → viewer must follow the ad's creator (`promotions.user_id`).
 *   - `type: 'local'`     → viewer's `profiles.city` must match the stored location.
 *                           With no usable location stored there is nothing to match
 *                           against, so the ad is served to no one rather than to
 *                           everyone.
 *   - `type: 'all' | 'similar'` → no audience-type gate ('similar' is a lookalike
 *                           expansion of 'followers'; nothing stored scores it).
 *   - `ageRange: [min, max]` → the viewer's age, derived from
 *                           `profile_private.date_of_birth`, must fall inside the
 *                           band. Viewers with NO stored DOB are EXCLUDED: an
 *                           unknown age cannot be proven to be in range.
 *   - any other key (`location`, `interest`, `country`, ...) → matched against the
 *                           viewer's profile when a backing column exists, else
 *                           the ad matches nobody (never over-serve).
 *
 * The predicate is intentionally strict: when the data needed to prove a match is
 * missing, the ad is not served. Over-serving a paid promotion was the bug;
 * under-serving a thinly-specified audience is the acceptable consequence.
 */

/** Audience keys the SQL evaluator understands. Kept in sync with the migration. */
export const TARGETABLE_KEYS = ['type', 'ageRange', 'location', 'city', 'region', 'country', 'interest', 'interests'] as const;

/** Creative-only keys carried in the same JSONB — never targeting constraints. */
export const NON_TARGETING_KEYS = ['ctaLabel', 'ctaUrl', 'gender'] as const;

/** Facts about the viewer, resolved once per request (never per promotion row). */
export interface ViewerFacts {
  id: string | null;
  /** `YYYY-MM-DD` from profile_private.date_of_birth, or null when never set. */
  dateOfBirth: string | null;
  /** profiles.city, or null. */
  city: string | null;
}

/**
 * The WHERE-clause expression that enforces targeting for every promotion row in
 * the result set.
 *
 * The row's own `target_audience` drives the age bounds, follower gate, location
 * and unmatchable-constraint flags via the SQL helpers; the viewer's facts are
 * bound parameters, so this costs one predicate per row and zero extra queries.
 * `creatorCol` is a fixed column literal supplied by the caller (never request
 * data); `startIndex` is the first placeholder index for the viewer parameters.
 *
 * The advertiser is exempt from their own audience: `usePromotions` /
 * `PromotionsManager` list a creator's OWN promotions (`.eq('user_id', me)`) to
 * render the ads dashboard, and a creator whose own profile falls outside the
 * band they targeted would otherwise see an empty dashboard. Exempting the owner
 * cannot over-serve an ad — clients already drop the viewer's own promos from the
 * feed (`p.user_id !== user.id`).
 */
export function targetingWhereClause(creatorCol: string, startIndex: number): string {
  return (
    `(public.promotion_matches_targeting(` +
    `target_audience, ${creatorCol}, ` +
    `$${startIndex}, $${startIndex + 1}, $${startIndex + 2}, ` +
    `public.promotion_target_age_min(target_audience), ` +
    `public.promotion_target_age_max(target_audience), ` +
    `public.promotion_target_requires_follow(target_audience), ` +
    `public.promotion_target_location(target_audience), ` +
    `public.promotion_target_unsupported(target_audience))` +
    ` OR ${creatorCol} = $${startIndex})`
  );
}

/**
 * Bound parameters for {@link targetingWhereClause}, in placeholder order:
 * viewer id, viewer date of birth, viewer city.
 */
export function targetingParams(viewer: ViewerFacts): unknown[] {
  return [viewer.id, viewer.dateOfBirth, viewer.city];
}