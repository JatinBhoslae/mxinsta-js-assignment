import { Router } from 'express';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { withUser, query } from '../db.js';

/**
 * Dedicated creator-marketplace router (Dec 2026):
 *  - GET    /marketplace/creators        browse creators (niche / price filters)
 *  - GET    /marketplace/offers          offers involving the caller
 *  - POST   /marketplace/offers          brand -> creator collab offer
 *  - PATCH  /marketplace/offers/:id      respond: accept / decline / counter
 *
 * Negotiation status flow (persisted on marketplace_offers.status):
 *   pending -> accepted | declined | countered
 *   countered (by the creator) -> accepted | declined (by the brand)
 *
 * RLS: marketplace_offers policies scope every statement to
 * app_current_user_id() (brand OR creator side for SELECT/UPDATE, brand side
 * for INSERT). All offer queries here run inside withUser() so the DB — not
 * this router — is the access boundary. The creator directory reads the
 * world-readable public profiles table and needs no scoping.
 */

const router = Router();

/** Accept a users.id | profiles.id | profiles.user_id and return the users.id. */
async function resolveUserIdViaDb(
  client: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> },
  id: string,
): Promise<string | null> {
  const direct = await client.query('SELECT id FROM users WHERE id = $1', [id]);
  if (direct.rows[0]) return direct.rows[0].id;
  const viaProfile = await client.query(
    'SELECT user_id FROM profiles WHERE id = $1 OR user_id = $1 LIMIT 1',
    [id],
  );
  return viaProfile.rows[0]?.user_id ?? null;
}

// ---------------------------------------------------------------------------
// BROWSE CREATORS
// ---------------------------------------------------------------------------

/**
 * GET /marketplace/offers?niche=&minRate=&maxRate=&creator=&search=
 * Offers where the caller is the brand or the creator, optionally filtered.
 */
router.get(
  '/offers',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { niche, minRate, maxRate, creator, search } = req.query as Record<string, string | undefined>;
    const where: string[] = [];
    const params: any[] = [];
    where.push(`(brand_id = $${params.push(req.user!.id)} OR creator_id = $${params.push(req.user!.id)})`);
    if (niche) where.push(`(o.niche ILIKE $${params.push(`%${niche}%`)})`);
    if (minRate !== undefined && minRate !== '') where.push(`o.rate >= $${params.push(Number(minRate))}`);
    if (maxRate !== undefined && maxRate !== '') where.push(`o.rate <= $${params.push(Number(maxRate))}`);
    if (creator) {
      const creatorId = await withUser(req.user!.id, (c) => resolveUserIdViaDb(c, creator));
      if (!creatorId) return res.json([]);
      where.push(`o.creator_id = $${params.push(creatorId)}`);
    }
    if (search) {
      where.push(`(o.message ILIKE $${params.push(`%${search}%`)})`);
    }
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        `SELECT o.*,
                bp.username AS brand_username, bp.display_name AS brand_display_name, bp.avatar_url AS brand_avatar_url,
                cp.username AS creator_username, cp.display_name AS creator_display_name, cp.avatar_url AS creator_avatar_url,
                cp.is_verified AS creator_is_verified
           FROM marketplace_offers o
           LEFT JOIN profiles bp ON bp.user_id = o.brand_id
           LEFT JOIN profiles cp ON cp.user_id = o.creator_id
          WHERE ${where.join(' AND ')}
          ORDER BY o.created_at DESC
          LIMIT 100`,
        params,
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

/**
 * GET /marketplace/creators?niche=&search=&limit=
 * Public creator directory (account_type creator|business), matching the
 * mobile creator-marketplace screen's fallback query.
 */
router.get(
  '/creators',
  asyncHandler(async (req: AuthedRequest, res) => {
    const { niche, search, limit } = req.query as Record<string, string | undefined>;
    const where: string[] = [`account_type IN ('creator','business')`];
    const params: any[] = [];
    if (niche) where.push(`creator_category ILIKE $${params.push(`%${niche}%`)}`);
    if (search) where.push(`(username ILIKE $${params.push(`%${search}%`)} OR display_name ILIKE $${params.push(`%${search}%`)})`);
    const cap = Math.min(Math.max(Number(limit) || 60, 1), 120);
    // profiles is world-readable (PUBLIC_READ_TABLES in data.ts); no RLS
    // scoping needed for this directory read.
    const rows = await query(
      `SELECT user_id, username, display_name, avatar_url, is_verified, creator_category,
              followers_count, posts_count, bio, account_type
         FROM profiles
        WHERE ${where.join(' AND ')}
        ORDER BY followers_count DESC NULLS LAST
        LIMIT $${params.push(cap)}`,
      params,
    );
    res.json(rows);
  }),
);

// ---------------------------------------------------------------------------
// CREATE OFFER
// ---------------------------------------------------------------------------

/**
 * POST /marketplace/offers
 * Body: { creator_id, message?, rate?, niche? }
 * The caller is the brand. creator_id may be a users.id or profiles.id.
 */
router.post(
  '/offers',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { creator_id, message, rate, niche } = req.body ?? {};
    if (!creator_id || typeof creator_id !== 'string') throw new ApiError(400, 'creator_id is required');
    if (rate !== undefined && rate !== null && (typeof rate !== 'number' || !isFinite(rate) || rate < 0)) {
      throw new ApiError(400, 'rate must be a non-negative number');
    }
    if (message !== undefined && (typeof message !== 'string' || message.length > 2000)) {
      throw new ApiError(400, 'message must be a string of at most 2000 characters');
    }
    const offer = await withUser(req.user!.id, async (c) => {
      const creatorId = await resolveUserIdViaDb(c, creator_id);
      if (!creatorId) throw new ApiError(404, 'Creator not found');
      if (creatorId === req.user!.id) throw new ApiError(400, 'Cannot send an offer to yourself');
      // Denormalise the niche from the creator profile when not supplied.
      let nicheValue = typeof niche === 'string' && niche.trim() ? niche.trim().slice(0, 80) : null;
      if (!nicheValue) {
        const prof = await c.query('SELECT creator_category FROM profiles WHERE user_id = $1', [creatorId]);
        nicheValue = prof.rows[0]?.creator_category ?? null;
      }
      const ins = await c.query(
        `INSERT INTO marketplace_offers (user_id, brand_id, creator_id, message, rate, status, niche, history)
         VALUES ($1, $1, $2, $3, $4, 'pending', $5, $6) RETURNING *`,
        [
          req.user!.id,
          creatorId,
          message ?? null,
          rate ?? null,
          nicheValue,
          JSON.stringify([{ by: req.user!.id, action: 'created', rate: rate ?? null, at: new Date().toISOString() }]),
        ],
      );
      return ins.rows[0];
    });
    res.status(201).json(offer);
  }),
);

// ---------------------------------------------------------------------------
// RESPOND / NEGOTIATE
// ---------------------------------------------------------------------------

/**
 * PATCH /marketplace/offers/:id
 * Body: { action: 'accept' | 'decline' | 'counter', rate?, message? }
 *  - accept/decline: only the counterparty of the current stage may respond.
 *    pending (brand offered)      -> creator responds.
 *    countered (creator countered) -> brand responds.
 *  - counter: only the creator may counter a pending offer; rate becomes the
 *    counter rate and status flips to 'countered'.
 * Every transition is appended to history (JSONB) and persisted.
 */
router.patch(
  '/offers/:id',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { action, rate, message } = req.body ?? {};
    if (!['accept', 'decline', 'counter'].includes(action)) {
      throw new ApiError(400, "action must be 'accept', 'decline' or 'counter'");
    }
    if (rate !== undefined && (typeof rate !== 'number' || !isFinite(rate) || rate < 0)) {
      throw new ApiError(400, 'rate must be a non-negative number');
    }
    if (message !== undefined && (typeof message !== 'string' || message.length > 2000)) {
      throw new ApiError(400, 'message must be a string of at most 2000 characters');
    }
    const updated = await withUser(req.user!.id, async (c) => {
      const sel = await c.query('SELECT * FROM marketplace_offers WHERE id = $1 FOR UPDATE', [req.params.id]);
      const offer = sel.rows[0];
      if (!offer) throw new ApiError(404, 'Offer not found');
      const me = req.user!.id;
      const isBrand = offer.brand_id === me;
      const isCreator = offer.creator_id === me;
      if (!isBrand && !isCreator) throw new ApiError(403, 'You are not a party to this offer');

      let nextStatus: string;
      let nextRate = offer.rate;
      if (action === 'counter') {
        if (!isCreator) throw new ApiError(403, 'Only the creator can counter an offer');
        if (offer.status !== 'pending') throw new ApiError(409, `Cannot counter an offer that is ${offer.status}`);
        if (rate === undefined || rate === null) throw new ApiError(400, 'counter requires a rate');
        nextStatus = 'countered';
        nextRate = rate;
      } else {
        // accept / decline
        const canRespond =
          (offer.status === 'pending' && isCreator) || (offer.status === 'countered' && isBrand);
        if (!canRespond) {
          throw new ApiError(409, offer.status === 'pending'
            ? 'Only the creator can accept or decline this offer'
            : `Cannot respond to an offer that is ${offer.status}`);
        }
        nextStatus = action === 'accept' ? 'accepted' : 'declined';
      }

      const historyEntry = {
        by: me,
        action,
        rate: nextRate,
        message: message ?? null,
        at: new Date().toISOString(),
      };
      const upd = await c.query(
        `UPDATE marketplace_offers
            SET status = $2,
                rate = $3,
                countered_by = CASE WHEN $2 = 'countered' THEN $4 ELSE countered_by END,
                history = COALESCE(history, '[]'::jsonb) || $5::jsonb
          WHERE id = $1
          RETURNING *`,
        [req.params.id, nextStatus, nextRate, me, JSON.stringify([historyEntry])],
      );
      return upd.rows[0];
    });
    res.json(updated);
  }),
);

export default router;