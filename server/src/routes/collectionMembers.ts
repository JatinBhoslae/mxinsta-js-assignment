// Collection membership: server-side invite / list / remove.
// Routes are registered on the data router BEFORE the generic /:table paths,
// mirroring how /link-history and /profile-mutes are handled.

import { Router } from 'express';
import { query, queryOne, withUser } from '../db.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';

const router = Router();

type MemberRole = 'owner' | 'editor' | 'viewer';

async function memberRole(collectionId: string, userId: string): Promise<MemberRole | null> {
  // Runs inside the caller's RLS context: with no app.current_user_id set, the
  // policies on collections/collection_members resolve app_current_user_id()
  // to NULL and both lookups would return empty.
  const row = await withUser(userId, (c) =>
    c.query(
      `SELECT CASE WHEN c.user_id = public.app_current_user_id() THEN 'owner' ELSE cm.role END AS role
       FROM collections c
       LEFT JOIN collection_members cm ON cm.collection_id = c.id AND cm.user_id = public.app_current_user_id()
       WHERE c.id = $1
         AND (c.user_id = public.app_current_user_id() OR cm.user_id = public.app_current_user_id())`,
      [collectionId],
    ).then((r) => (r.rows[0]?.role as MemberRole | undefined) ?? null),
  );
  return row;
}

// --- COLLECTION CRUD (the client's api.from('collections') paths) -------

/** GET /data/collections — the caller's OWN collections (useCollections rail). */
router.get(
  '/collections',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        `SELECT c.*, (SELECT count(*) FROM collection_items ci WHERE ci.collection_id = c.id) AS item_count
         FROM collections c
         WHERE c.user_id = public.app_current_user_id()
         ORDER BY c.created_at DESC`,
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

/** POST /data/collections — create; ownership forced server-side. */
router.post(
  '/collections',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) throw new ApiError(400, 'name is required');
    const cover = req.body?.cover_image ? String(req.body.cover_image) : null;
    const isPrivate = !!req.body?.is_private;
    const row = await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO collections (user_id, name, cover_image, is_private)
         VALUES (public.app_current_user_id(), $1, $2, $3) RETURNING *`,
        [name.slice(0, 120), cover, isPrivate],
      ).then((r) => r.rows[0]),
    );
    res.json(row);
  }),
);

/** DELETE /data/collections/:id — owner only. */
router.delete(
  '/collections/:id',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const role = await memberRole(req.params.id, req.user!.id);
    if (role !== 'owner') throw new ApiError(403, 'Only the collection owner can delete it');
    await withUser(req.user!.id, (c) =>
      c.query('DELETE FROM collections WHERE id = $1', [req.params.id]),
    );
    res.json({ ok: true });
  }),
);

/** GET /data/collections/shared — collections I own OR am a member of. */
router.get(
  '/collections/shared',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        `SELECT c.id, c.user_id, c.name, c.cover_image, c.is_private, c.created_at,
                cm.role AS my_role,
                (SELECT count(*) FROM collection_items ci WHERE ci.collection_id = c.id) AS item_count
         FROM collections c
         LEFT JOIN collection_members cm ON cm.collection_id = c.id AND cm.user_id = public.app_current_user_id()
         WHERE c.user_id = public.app_current_user_id()
            OR cm.user_id = public.app_current_user_id()
         ORDER BY c.created_at DESC`,
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

/** GET /data/collections/:id/members — roster (owner/editor/viewer all allowed). */
router.get(
  '/collections/:id/members',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const role = await memberRole(req.params.id, req.user!.id);
    if (!role) throw new ApiError(403, 'You do not have access to this collection');
    const rows = await query(
      `SELECT cm.id, cm.user_id, cm.role, cm.created_at, p.username, p.display_name, p.avatar_url
       FROM collection_members cm
       JOIN profiles p ON p.user_id = cm.user_id
       WHERE cm.collection_id = $1
       ORDER BY cm.created_at ASC`,
      [req.params.id],
    );
    const owner = await withUser(req.user!.id, (c) =>
      c.query('SELECT user_id FROM collections WHERE id = $1', [req.params.id]).then((r) => r.rows[0] ?? null),
    );
    const ownerProfile = owner
      ? await queryOne(
          `SELECT user_id, username, display_name, avatar_url FROM profiles WHERE user_id = $1`,
          [owner.user_id],
        )
      : null;
    res.json([
      ...(ownerProfile ? [{ ...ownerProfile, role: 'owner', is_owner_row: true }] : []),
      ...rows,
    ]);
  }),
);

/** POST /data/collections/:id/members { username, role } — owner invites by username. */
router.post(
  '/collections/:id/members',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { username, role = 'viewer' } = req.body || {};
    if (!username) throw new ApiError(400, 'username is required');
    if (!['editor', 'viewer'].includes(role)) throw new ApiError(400, "role must be 'editor' or 'viewer'");

    const collection = await withUser(req.user!.id, (c) =>
      c.query('SELECT user_id FROM collections WHERE id = $1', [req.params.id]).then((r) => r.rows[0] ?? null),
    );
    if (!collection) throw new ApiError(404, 'Collection not found');
    if (collection.user_id !== req.user!.id) throw new ApiError(403, 'Only the collection owner can invite members');

    const target = await queryOne<{ user_id: string; username: string }>(
      'SELECT user_id, username FROM profiles WHERE username = $1',
      [String(username)],
    );
    if (!target) throw new ApiError(404, `No user found with username "${username}"`);
    if (target.user_id === collection.user_id) throw new ApiError(400, 'That user already owns this collection');

    const row = await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO collection_members (collection_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (collection_id, user_id) DO UPDATE SET role = EXCLUDED.role
         RETURNING id, collection_id, user_id, role, created_at`,
        [req.params.id, target.user_id, role],
      ).then((r) => r.rows[0]),
    );
    res.json({ ...row, username: target.username });
  }),
);

/** DELETE /data/collections/:id/members/:userId — owner removes anyone; member removes self. */
router.delete(
  '/collections/:id/members/:userId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const collection = await withUser(req.user!.id, (c) =>
      c.query('SELECT user_id FROM collections WHERE id = $1', [req.params.id]).then((r) => r.rows[0] ?? null),
    );
    if (!collection) throw new ApiError(404, 'Collection not found');
    if (collection.user_id !== req.user!.id && req.params.userId !== req.user!.id) {
      throw new ApiError(403, 'Only the owner can remove other members');
    }
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        'DELETE FROM collection_members WHERE collection_id = $1 AND user_id = $2 RETURNING id',
        [req.params.id, req.params.userId],
      ).then((r) => r.rows),
    );
    res.json({ removed: rows.length });
  }),
);

export const canEditCollection = async (collectionId: string, userId: string): Promise<boolean> => {
  const role = await memberRole(collectionId, userId);
  return role === 'owner' || role === 'editor';
};

export default router;
