import { Router } from 'express';
import { pool, withUser, type QueryableClient } from '../db.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';

const router = Router();

/**
 * POST /rpc/:fn
 * Replaces api.rpc('fn_name', params).
 * The user_id is injected from the JWT (replacing auth.uid()).
 */
router.post(
  '/:fn',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const fn = req.params.fn;
    const userId = req.user!.id;
    const body = req.body || {};

    // Every branch runs inside withUser() so the app.current_user_id GUC and
    // the function call share ONE connection. The original plain-pool version
    // (and a naive withUser wrapper that still queried through the pool)
    // failed twice over: pool.query picks a random connection, so the GUC set
    // on the transaction client never reached the SQL function — SECURITY
    // DEFINER inserts threw not-null violations (memorialization, activity
    // log) and RLS writes silently no-op'd (set_dm_privacy).
    await withUser(userId, async (db) => {
      const one = async (text: string, params?: any[]): Promise<any | null> => {
        const res = await db.query(text, params);
        return (res.rows?.[0] as any) ?? null;
      };
      switch (fn) {
        case 'create_conversation_with_participant': {
          const otherUserId = body.other_user_id;
          if (!otherUserId) throw new ApiError(400, 'other_user_id is required');
          // BUILD 1: respect the target's allow_messages_from before opening
          // a new DM thread (existing conversations are reused by the SQL fn,
          // so gate here where we know it's a NEW conversation attempt).
          const existing = await one(
            `SELECT cp1.conversation_id
             FROM conversation_participants cp1
             JOIN conversation_participants cp2 ON cp2.conversation_id = cp1.conversation_id
             WHERE cp1.user_id = $1 AND cp2.user_id = $2
             LIMIT 1`,
            [userId, otherUserId],
          );
          if (!existing) {
            // BUILD 1: gate on the target's allow_messages_from — read AS THE
            // TARGET (RLS-scoped table; plain-pool reads always see NULL).
            const other = await withUser(otherUserId, (db) =>
              db.query<{ value: string | null; following: boolean }>(
                `SELECT up.allow_messages_from AS value,
                        EXISTS (SELECT 1 FROM follows f WHERE f.following_id = $1 AND f.follower_id = $2) AS following
                 FROM (SELECT $1::uuid AS uid) t
                 LEFT JOIN user_preferences up ON up.user_id = t.uid`,
                [otherUserId, userId],
              ).then((r) => r.rows[0] ?? null),
            );
            const value = other?.value ?? 'everyone';
            if (value === 'no_one') throw new ApiError(403, `This account doesn't accept new messages`);
            if (value === 'follows' && !other?.following) throw new ApiError(403, `Only people this account follows can message them`);
          }
          const result = await one(
            'SELECT create_conversation_with_participant($1, $2)',
            [userId, otherUserId],
          );
          res.json(result?.create_conversation_with_participant ?? null);
          return;
        }
        case 'subscribe_verified': {
          const result = await one('SELECT subscribe_verified($1)', [userId]);
          res.json(result);
          return;
        }
        case 'subscribe_to_creator': {
          const { creator_id, tier_id } = body;
          if (!creator_id || !tier_id) throw new ApiError(400, 'creator_id and tier_id are required');
          const result = await one('SELECT subscribe_to_creator($1, $2, $3)', [userId, creator_id, tier_id]);
          res.json(result);
          return;
        }
        case 'cancel_subscription': {
          // subscription_id is required and ownership is re-checked inside the
          // SQL function (subscriber_id = caller), so ids can never cross users.
          const { subscription_id } = body;
          if (!subscription_id) throw new ApiError(400, 'subscription_id is required');
          const result = await one('SELECT cancel_subscription($1, $2)', [userId, subscription_id]);
          res.json({ ok: result?.cancel_subscription ?? false });
          return;
        }
        case 'purchase_gift': {
          const { recipient_id, gift_id, context_type, context_id } = body;
          if (!recipient_id || !gift_id || !context_type) throw new ApiError(400, 'recipient_id, gift_id, context_type are required');
          const result = await one('SELECT purchase_gift($1, $2, $3, $4, $5)', [userId, recipient_id, gift_id, context_type, context_id ?? null]);
          res.json(result);
          return;
        }
        case 'wallet_topup': {
          const { amount } = body;
          if (!amount) throw new ApiError(400, 'amount is required');
          const result = await one('SELECT wallet_topup($1, $2)', [userId, amount]);
          res.json(result);
          return;
        }
        case 'record_ad_event': {
          const { promotion_id, event_type } = body;
          if (!promotion_id || !event_type) throw new ApiError(400, 'promotion_id and event_type are required');
          const result = await one('SELECT record_ad_event($1, $2, $3)', [userId, promotion_id, event_type]);
          res.json(result);
          return;
        }
        case 'is_demo_mode': {
          const result = await one('SELECT is_demo_mode()');
          res.json(result);
          return;
        }
        case 'prune_link_history': {
          // Cron entry point (admin/scheduler auth is the bearer token); also runs inside GET /data/link-history.
          // Runs on the plain pool deliberately: it is a global sweep, not user-scoped.
          const { rows } = await pool.query('SELECT public.prune_link_history() AS removed');
          res.json({ removed: rows[0]?.removed ?? 0 });
          return;
        }
        // Crew 7 — Your Activity / memorialization / DM privacy / notif channels.
        // The backing tables are NOT in the generic /data allowlist (data.ts is
        // frozen for crew 7), so all writes go through SECURITY DEFINER SQL
        // functions (db/migrations/20261211_activity_privacy.sql). The functions
        // re-derive the caller from public.app_current_user_id() — the JWT-set
        // GUC — so these params can never touch another user's rows.
        case 'upsert_activity_seconds': {
          const seconds = Math.floor(Number(body.seconds));
          if (!Number.isFinite(seconds) || seconds <= 0) {
            throw new ApiError(400, 'seconds must be a positive number');
          }
          const result = await one('SELECT to_jsonb(public.upsert_activity_seconds($1)) AS row', [seconds]);
          res.json(result?.row ?? null);
          return;
        }
        case 'record_memorial_request': {
          const accountUsername = String(body.account_username ?? '').trim();
          if (!accountUsername) throw new ApiError(400, 'account_username is required');
          const relationship = body.relationship != null ? String(body.relationship).slice(0, 120) : null;
          const message = body.message != null ? String(body.message).slice(0, 1000) : null;
          const result = await one('SELECT to_jsonb(public.record_memorial_request($1, $2, $3)) AS row', [
            accountUsername.slice(0, 120),
            relationship,
            message,
          ]);
          res.json(result?.row ?? null);
          return;
        }
        case 'get_my_memorial_requests': {
          const result = await one('SELECT COALESCE(json_agg(r), \'[]\'::json) AS rows FROM public.get_my_memorial_requests() r');
          res.json(result?.rows ?? []);
          return;
        }
        case 'get_my_activity_week': {
          const result = await one('SELECT COALESCE(json_agg(r), \'[]\'::json) AS rows FROM public.get_my_activity_week() r');
          res.json(result?.rows ?? []);
          return;
        }
        case 'set_dm_privacy': {
          const mp = body.message_privacy != null ? String(body.message_privacy) : null;
          const gp = body.group_privacy != null ? String(body.group_privacy) : null;
          const rr = typeof body.show_read_receipts === 'boolean' ? body.show_read_receipts : null;
          const result = await one('SELECT to_jsonb(public.set_dm_privacy($1, $2, $3)) AS row', [mp, gp, rr]);
          res.json(result?.row ?? null);
          return;
        }
        case 'set_interaction_privacy': {
          // BUILD 1/2: tags / mentions / messages audience + hide-like-counts.
          const at = body.allow_tags_from != null ? String(body.allow_tags_from) : null;
          const am = body.allow_mentions_from != null ? String(body.allow_mentions_from) : null;
          const amf = body.allow_messages_from != null ? String(body.allow_messages_from) : null;
          const hlc = typeof body.hide_like_counts === 'boolean' ? body.hide_like_counts : null;
          const result = await one('SELECT to_jsonb(public.set_interaction_privacy($1, $2, $3, $4)) AS row', [at, am, amf, hlc]);
          res.json(result?.row ?? null);
          return;
        }
        case 'set_notif_channels': {
          const ne = typeof body.notif_email === 'boolean' ? body.notif_email : null;
          const ns = typeof body.notif_sms === 'boolean' ? body.notif_sms : null;
          const result = await one('SELECT to_jsonb(public.set_notif_channels($1, $2)) AS row', [ne, ns]);
          res.json(result?.row ?? null);
          return;
        }
        default:
          throw new ApiError(404, `Unknown RPC function: ${fn}`);
      }
    });
  }),
);

export default router;
