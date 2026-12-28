import { Router } from 'express';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { pool, query, queryOne, withUser } from '../db.js';
import { notifyChange } from '../realtime/notify.js';

/**
 * Feature-batch router (Dec 2026):
 *  - Broadcast Channels (create/join/post/react/poll)
 *  - Restrict accounts
 *  - View-once media enforcement
 *  - Professional dashboard / media kit
 *  - Branded content tags
 *  - Trial reels
 */

const router = Router();

/**
 * Resolve a client-supplied profile identifier to the owning `users.id`.
 *
 * `profiles` has BOTH an `id` (surrogate PK) and a `user_id` (FK -> users.id).
 * They are equal for some rows and different for others, so a client holding
 * a profiles.id can accidentally send a value that is not a users.id. Every
 * RLS policy in this schema compares against `users.id`
 * (app_current_user_id()), and the feature tables' FKs point at users(id), so
 * both forms must be normalised to the users.id before use.
 *
 * Accepts: a users.id, a profiles.id, or a profiles.user_id. Returns null
 * when nothing matches.
 */
async function resolveUserId(profileId: string): Promise<string | null> {
  if (!profileId || typeof profileId !== 'string') return null;
  const direct = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [profileId]);
  if (direct) return direct.id;
  const viaProfile = await queryOne<{ user_id: string }>(
    'SELECT user_id FROM profiles WHERE id = $1 OR user_id = $1 LIMIT 1',
    [profileId],
  );
  return viaProfile?.user_id ?? null;
}

// ---------------------------------------------------------------------------
// BROADCAST CHANNELS
// ---------------------------------------------------------------------------

/** Create a channel (owner auto-added as member). */
router.post('/broadcast-channels', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { name, description, avatar_url } = req.body ?? {};
  if (!name || typeof name !== 'string' || name.trim().length === 0 || name.length > 60) {
    throw new ApiError(400, 'Channel name must be 1-60 characters');
  }
  const code = Math.random().toString(36).slice(2, 10);
  // The broadcast tables carry RLS policies that read public.app_current_user_id(),
  // so the writes must run inside withUser() (the plain pool has no GUC set and
  // the DB rejects the row).
  const channel = await withUser(req.user!.id, async (c) => {
    const { rows } = await c.query(
      `INSERT INTO broadcast_channels (owner_id, name, description, avatar_url, invite_link_code)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.user!.id, name.trim(), description ?? null, avatar_url ?? null, code],
    );
    await c.query(
      `INSERT INTO broadcast_channel_members (channel_id, user_id, role) VALUES ($1, $2, 'owner')
       ON CONFLICT DO NOTHING`,
      [rows[0].id, req.user!.id],
    );
    // The owner counts as a member, so member_count starts at 1.
    await c.query(
      `UPDATE broadcast_channels
          SET member_count = (SELECT count(*) FROM broadcast_channel_members WHERE channel_id = $1)
        WHERE id = $1`,
      [rows[0].id],
    );
    return rows[0];
  });
  notifyChange(`broadcast-channel-${channel.id}`, 'INSERT', channel);
  res.status(201).json(channel);
}));

/** List channels the user owns or is a member of. */
router.get('/broadcast-channels', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `SELECT c.*, m.role AS my_role
         FROM broadcast_channels c
         JOIN broadcast_channel_members m ON m.channel_id = c.id AND m.user_id = $1
        ORDER BY c.updated_at DESC`,
      [req.user!.id],
    ).then((r) => r.rows),
  );
  res.json(rows);
}));

/** Discover public channels (for the directory). */
router.get('/broadcast-channels/discover', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `SELECT c.id, c.name, c.description, c.avatar_url, c.member_count,
              p.username AS owner_username, p.display_name AS owner_display_name, p.avatar_url AS owner_avatar_url
         FROM broadcast_channels c
         JOIN users u ON u.id = c.owner_id
         JOIN profiles p ON p.user_id = u.id
        WHERE c.id NOT IN (SELECT channel_id FROM broadcast_channel_members WHERE user_id = $1)
        ORDER BY c.member_count DESC
        LIMIT 30`,
      [req.user!.id],
    ).then((r) => r.rows),
  );
  res.json(rows);
}));

/** Get one channel with members. */
router.get('/broadcast-channels/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { channel, members } = await withUser(req.user!.id, async (c) => {
    const { rows } = await c.query(
      `SELECT c.*, m.role AS my_role
         FROM broadcast_channels c
         LEFT JOIN broadcast_channel_members m ON m.channel_id = c.id AND m.user_id = $2
        WHERE c.id = $1`,
      [req.params.id, req.user!.id],
    );
    const found = rows[0];
    if (!found) return { channel: null, members: [] };
    const mem = await c.query(
      `SELECT m.user_id, m.role, m.joined_at, p.username, p.display_name, p.avatar_url, p.is_verified
         FROM broadcast_channel_members m
         JOIN profiles p ON p.user_id = m.user_id
        WHERE m.channel_id = $1
        ORDER BY m.role = 'owner' DESC, m.joined_at ASC
        LIMIT 200`,
      [req.params.id],
    );
    return { channel: found, members: mem.rows };
  });
  if (!channel) throw new ApiError(404, 'Channel not found');
  res.json({ ...channel, members });
}));

/** Join a channel. */
router.post('/broadcast-channels/:id/join', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  await withUser(req.user!.id, async (c) => {
    const { rows } = await c.query(`SELECT id, owner_id FROM broadcast_channels WHERE id = $1`, [req.params.id]);
    if (!rows[0]) throw new ApiError(404, 'Channel not found');
    await c.query(
      `INSERT INTO broadcast_channel_members (channel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.params.id, req.user!.id],
    );
    await c.query(
      `UPDATE broadcast_channels SET member_count = (SELECT count(*) FROM broadcast_channel_members WHERE channel_id = $1) WHERE id = $1`,
      [req.params.id],
    );
  });
  notifyChange('broadcast_channel_members', 'INSERT', { channel_id: req.params.id, user_id: req.user!.id });
  res.json({ ok: true });
}));

/** Leave a channel (owner cannot leave; transfer or delete instead). */
router.delete('/broadcast-channels/:id/join', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  await withUser(req.user!.id, async (c) => {
    const { rows } = await c.query(`SELECT owner_id FROM broadcast_channels WHERE id = $1`, [req.params.id]);
    const channel = rows[0];
    if (!channel) throw new ApiError(404, 'Channel not found');
    if (channel.owner_id === req.user!.id) throw new ApiError(400, 'Owner cannot leave. Delete the channel instead.');
    await c.query(`DELETE FROM broadcast_channel_members WHERE channel_id = $1 AND user_id = $2`, [req.params.id, req.user!.id]);
    await c.query(
      `UPDATE broadcast_channels SET member_count = (SELECT count(*) FROM broadcast_channel_members WHERE channel_id = $1) WHERE id = $1`,
      [req.params.id],
    );
  });
  res.json({ ok: true });
}));

/** Delete a channel (owner only). */
router.delete('/broadcast-channels/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rowCount = await withUser(req.user!.id, (c) =>
    c.query(`DELETE FROM broadcast_channels WHERE id = $1 AND owner_id = $2`, [req.params.id, req.user!.id]).then((r) => r.rowCount),
  );
  if (rowCount === 0) throw new ApiError(403, 'Only the owner can delete a channel');
  notifyChange('broadcast_channels', 'DELETE', { id: req.params.id });
  res.json({ ok: true });
}));

/** Post a message to a channel (owner only). */
router.post('/broadcast-channels/:id/messages', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { text, message_type = 'text', media_url, poll, link_url } = req.body ?? {};
  if (!text && !media_url && !poll && !link_url) throw new ApiError(400, 'Message content required');
  const row = await withUser(req.user!.id, async (c) => {
    const { rows } = await c.query(`SELECT id, owner_id FROM broadcast_channels WHERE id = $1`, [req.params.id]);
    const channel = rows[0];
    if (!channel) throw new ApiError(404, 'Channel not found');
    if (channel.owner_id !== req.user!.id) throw new ApiError(403, 'Only the channel owner can post');
    const ins = await c.query(
      `INSERT INTO broadcast_messages (channel_id, sender_id, text, message_type, media_url, poll, link_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.params.id, req.user!.id, text ?? null, message_type, media_url ?? null, poll ?? null, link_url ?? null],
    );
    await c.query(`UPDATE broadcast_channels SET updated_at = now() WHERE id = $1`, [req.params.id]);
    return ins.rows[0];
  });
  notifyChange(`broadcast-channel-${req.params.id}`, 'INSERT', row);
  res.status(201).json(row);
}));

/** Fetch channel messages (paginated). */
router.get('/broadcast-channels/:id/messages', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const rows = await withUser(req.user!.id, async (c) => {
    const member = await c.query(
      `SELECT 1 FROM broadcast_channel_members WHERE channel_id = $1 AND user_id = $2`,
      [req.params.id, req.user!.id],
    );
    if (member.rows.length === 0) throw new ApiError(403, 'Join the channel to read messages');
    const { rows: msgs } = await c.query(
      `SELECT b.*, p.username, p.display_name, p.avatar_url, p.is_verified
         FROM broadcast_messages b
         JOIN profiles p ON p.user_id = b.sender_id
        WHERE b.channel_id = $1 AND ($2::timestamptz IS NULL OR b.created_at < $2)
        ORDER BY b.created_at DESC
        LIMIT 30`,
      [req.params.id, before],
    );
    return msgs;
  });
  res.json(rows);
}));

/** React to a channel message (members only). */
router.post('/broadcast-messages/:id/react', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { emoji } = req.body ?? {};
  if (!emoji || typeof emoji !== 'string' || emoji.length > 8) throw new ApiError(400, 'Invalid emoji');
  const reacted = await withUser(req.user!.id, async (c) => {
    const msg = await c.query(
      `SELECT b.channel_id FROM broadcast_messages b
        JOIN broadcast_channel_members m ON m.channel_id = b.channel_id AND m.user_id = $2
       WHERE b.id = $1`,
      [req.params.id, req.user!.id],
    );
    if (msg.rows.length === 0) throw new ApiError(403, 'Members only');
    // toggle
    const existing = await c.query(
      `SELECT id FROM broadcast_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
      [req.params.id, req.user!.id, emoji],
    );
    if (existing.rows.length > 0) {
      await c.query(`DELETE FROM broadcast_reactions WHERE id = $1`, [existing.rows[0].id]);
      return false;
    }
    await c.query(
      `INSERT INTO broadcast_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [req.params.id, req.user!.id, emoji],
    );
    return true;
  });
  res.json({ ok: true, reacted });
}));

/** Vote on a channel poll (members only). */
router.post('/broadcast-messages/:id/vote', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { option_index } = req.body ?? {};
  if (typeof option_index !== 'number' || option_index < 0) throw new ApiError(400, 'Invalid option');
  const tally = await withUser(req.user!.id, async (c) => {
    const msg = await c.query(
      `SELECT b.channel_id FROM broadcast_messages b
        JOIN broadcast_channel_members m ON m.channel_id = b.channel_id AND m.user_id = $2
       WHERE b.id = $1 AND b.message_type = 'poll'`,
      [req.params.id, req.user!.id],
    );
    if (msg.rows.length === 0) throw new ApiError(403, 'Members only');
    await c.query(
      `INSERT INTO broadcast_poll_votes (message_id, user_id, option_index) VALUES ($1, $2, $3)
       ON CONFLICT (message_id, user_id) DO UPDATE SET option_index = $3`,
      [req.params.id, req.user!.id, option_index],
    );
    const t = await c.query(
      `SELECT option_index, count(*)::int AS votes FROM broadcast_poll_votes WHERE message_id = $1 GROUP BY option_index`,
      [req.params.id],
    );
    return t.rows;
  });
  res.json({ ok: true, tally });
}));

// ---------------------------------------------------------------------------
// RESTRICT
// ---------------------------------------------------------------------------

/** Restrict an account: their comments become hidden-by-default, no read receipts. */
router.post('/users/:id/restrict', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const target = req.params.id;
  if (target === req.user!.id) throw new ApiError(400, 'Cannot restrict yourself');
  await withUser(req.user!.id, (c) =>
    c.query(
      `INSERT INTO restricted_accounts (user_id, restricted_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user!.id, target],
    ),
  );
  res.json({ ok: true, restricted: true });
}));

router.delete('/users/:id/restrict', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  await withUser(req.user!.id, (c) =>
    c.query(`DELETE FROM restricted_accounts WHERE user_id = $1 AND restricted_id = $2`, [req.user!.id, req.params.id]),
  );
  res.json({ ok: true, restricted: false });
}));

router.get('/users/restricted', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `SELECT r.restricted_id AS user_id, r.created_at, p.username, p.display_name, p.avatar_url
         FROM restricted_accounts r
         JOIN profiles p ON p.user_id = r.restricted_id
        WHERE r.user_id = $1
        ORDER BY r.created_at DESC`,
      [req.user!.id],
    ).then((r) => r.rows),
  );
  res.json(rows);
}));

// ---------------------------------------------------------------------------
// VIEW-ONCE MEDIA
// ---------------------------------------------------------------------------

/** Mark a view-once message as viewed. Second read from a non-sender is rejected. */
router.post('/messages/:id/view', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const msg = await queryOne(
    `SELECT id, sender_id, is_view_once, viewed_by FROM messages WHERE id = $1`,
    [req.params.id],
  );
  if (!msg) throw new ApiError(404, 'Message not found');
  if (!msg.is_view_once) return res.json({ ok: true, media_available: true });
  if (msg.sender_id === req.user!.id) return res.json({ ok: true, media_available: true, is_sender: true });
  if (msg.viewed_by && msg.viewed_by !== req.user!.id) {
    return res.status(410).json({ ok: false, media_available: false, error: 'Photo expired' });
  }
  await pool.query(`UPDATE messages SET viewed_by = $2, viewed_at = now() WHERE id = $1 AND viewed_by IS NULL`, [req.params.id, req.user!.id]);
  res.json({ ok: true, media_available: true });
}));

// ---------------------------------------------------------------------------
// PROFESSIONAL DASHBOARD / MEDIA KIT
// ---------------------------------------------------------------------------

/** Get my media kit (auto-creates an empty one). */
router.get('/media-kit', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const kit = await withUser(req.user!.id, async (c) => {
    const existing = await c.query(`SELECT * FROM media_kits WHERE user_id = $1`, [req.user!.id]);
    if (existing.rows.length > 0) return existing.rows[0];
    const { rows } = await c.query(
      `INSERT INTO media_kits (user_id) VALUES ($1) RETURNING *`,
      [req.user!.id],
    );
    return rows[0];
  });
  res.json(kit);
}));

/** Update my media kit. */
router.patch('/media-kit', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const allowed = ['headline', 'categories', 'audience_gender_split', 'audience_top_locations', 'audience_age_ranges', 'starting_rate', 'contact_email', 'is_public'] as const;
  const sets: string[] = [];
  const vals: any[] = [];
  allowed.forEach((col) => {
    if (req.body?.[col] !== undefined) {
      sets.push(`${col} = $${vals.length + 1}`);
      vals.push(req.body[col]);
    }
  });
  if (sets.length === 0) throw new ApiError(400, 'Nothing to update');
  sets.push(`updated_at = now()`);
  vals.push(req.user!.id);
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `UPDATE media_kits SET ${sets.join(', ')} WHERE user_id = $${vals.length} RETURNING *`,
      vals,
    ).then((r) => r.rows),
  );
  if (rows.length === 0) throw new ApiError(404, 'Media kit not found');
  res.json(rows[0]);
}));

/** Public media kit view (for brands). */
router.get('/users/:id/media-kit', asyncHandler(async (req, res) => {
  const kit = await queryOne(
    `SELECT mk.*, p.username, p.display_name, p.avatar_url, p.is_verified, p.bio,
            (SELECT count(*) FROM follows f WHERE f.following_id = p.user_id)::int AS followers_count
       FROM media_kits mk
       JOIN profiles p ON p.user_id = mk.user_id
      WHERE mk.user_id = $1 AND mk.is_public = true`,
    [req.params.id],
  );
  if (!kit) throw new ApiError(404, 'Media kit not published');
  res.json(kit);
}));

// ---------------------------------------------------------------------------
// BRANDED CONTENT
// ---------------------------------------------------------------------------

/** Tag a post/reel as paid partnership with a brand. */
router.post('/branded-content', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { post_id, reel_id, brand_profile_id } = req.body ?? {};
  if (!brand_profile_id || (!post_id && !reel_id)) throw new ApiError(400, 'post_id or reel_id and brand_profile_id required');
  // `brand_profile_id` is stored as a users.id (FK -> users.id) and compared
  // against app_current_user_id() by the RLS policy. Clients however often
  // hold a profiles.id, because profiles.id and profiles.user_id are two
  // different columns that only happen to be equal for some rows. Resolve
  // either form to the owning users.id before the insert, otherwise the RLS
  // check silently fails with "violates row-level security policy".
  const brandUserId = await resolveUserId(brand_profile_id);
  if (!brandUserId) throw new ApiError(404, 'Brand profile not found');
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `INSERT INTO branded_content_tags (post_id, reel_id, brand_profile_id, status)
       VALUES ($1, $2, $3, 'pending') RETURNING *`,
      [post_id ?? null, reel_id ?? null, brandUserId],
    ).then((r) => r.rows),
  );
  res.status(201).json(rows[0]);
}));

/** Brand approves/declines a partnership tag. */
router.patch('/branded-content/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { status } = req.body ?? {};
  if (!['approved', 'declined'].includes(status)) throw new ApiError(400, 'Invalid status');
  const brandUserId = await resolveUserId(req.user!.id);
  const rows = await withUser(req.user!.id, (c) =>
    c.query(
      `UPDATE branded_content_tags SET status = $2
        WHERE id = $1 AND brand_profile_id = $3 RETURNING *`,
      [req.params.id, status, brandUserId ?? req.user!.id],
    ).then((r) => r.rows),
  );
  if (rows.length === 0) throw new ApiError(404, 'Tag not found or not your brand');
  res.json(rows[0]);
}));

/** Get branded content tag for a post/reel (public). */
router.get('/branded-content', asyncHandler(async (req, res) => {
  const { post_id, reel_id } = req.query;
  if (!post_id && !reel_id) throw new ApiError(400, 'post_id or reel_id required');
  const rows = await query(
    `SELECT b.id, b.status, p.username AS brand_username, p.display_name AS brand_display_name, p.avatar_url AS brand_avatar_url, p.is_verified AS brand_is_verified
       FROM branded_content_tags b
       JOIN profiles p ON p.user_id = b.brand_profile_id
      WHERE b.status = 'approved' AND ($1::uuid IS NULL OR b.post_id = $1) AND ($2::uuid IS NULL OR b.reel_id = $2)`,
    [post_id ?? null, reel_id ?? null],
  );
  res.json(rows);
}));

// ---------------------------------------------------------------------------
// TRIAL REELS
// ---------------------------------------------------------------------------

/** Publish a reel as a trial (shown to non-followers sample). */
router.post('/reels/:id/trial', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(
    `UPDATE reels SET is_trial = true, trial_group_size = $2
      WHERE id = $1 AND user_id = $3 RETURNING *`,
    [req.params.id, Math.max(100, Math.min(10000, Number(req.body?.group_size) || 500)), req.user!.id],
  );
  if (rows.length === 0) throw new ApiError(404, 'Reel not found');
  res.json(rows[0]);
}));

/** Promote a trial reel to full publish. */
router.delete('/reels/:id/trial', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(
    `UPDATE reels SET is_trial = false, trial_group_size = NULL
      WHERE id = $1 AND user_id = $2 RETURNING *`,
    [req.params.id, req.user!.id],
  );
  if (rows.length === 0) throw new ApiError(404, 'Reel not found');
  res.json(rows[0]);
}));

/** My trial reels with performance summary. */
router.get('/reels/trials', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const rows = await query(
    `SELECT r.*, 
            (SELECT count(*)::int FROM likes l WHERE l.reel_id = r.id) AS trial_likes,
            (SELECT count(*)::int FROM comments c WHERE c.reel_id = r.id) AS trial_comments,
            (SELECT count(*)::int FROM follows f WHERE f.follower_id IN (
                SELECT user_id FROM likes WHERE reel_id = r.id) AND f.following_id = r.user_id) AS trial_follows
       FROM reels r
      WHERE r.user_id = $1 AND r.is_trial = true
      ORDER BY r.created_at DESC`,
    [req.user!.id],
  );
  res.json(rows);
}));

// ---------------------------------------------------------------------------
// TRANSLATE (server-side proxy hook; plugs into any provider)
// ---------------------------------------------------------------------------

const TRANSLATE_CACHE = new Map<string, { text: string; at: number }>();
const CACHE_TTL = 1000 * 60 * 30;

router.post('/translate', asyncHandler(async (req, res) => {
  const { text, target = 'en', source } = req.body ?? {};
  if (!text || typeof text !== 'string' || text.length > 5000) throw new ApiError(400, 'text required (max 5000 chars)');
  const key = `${source ?? 'auto'}:${target}:${text}`;
  const hit = TRANSLATE_CACHE.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return res.json({ translated: hit.text, cached: true });

  const provider = process.env.TRANSLATE_PROVIDER || 'none';
  if (provider === 'none') {
    return res.json({ translated: text, provider: 'none' });
  }
  // Provider hooks (add keys as needed). LibreTranslate-compatible default.
  const endpoint = process.env.TRANSLATE_ENDPOINT;
  if (!endpoint) return res.json({ translated: text, provider: 'none' });
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, source: source || 'auto', target, format: 'text' }),
  });
  if (!resp.ok) return res.json({ translated: text, provider: 'error' });
  const data: any = await resp.json();
  const translated = data.translatedText ?? text;
  TRANSLATE_CACHE.set(key, { text: translated, at: Date.now() });
  res.json({ translated, provider });
}));

export default router;
