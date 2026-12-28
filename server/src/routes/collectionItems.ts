import { Router } from 'express';
import { query, queryOne, withUser } from '../db.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';

const router = Router();

async function memberRole(collectionId: string, userId: string): Promise<'owner' | 'editor' | 'viewer' | null> {
  // Both lookups run inside the caller's RLS context: collections has a SELECT
  // policy now, so a plain-pool read of someone else's collection returns empty.
  const role = await withUser(userId, (c) =>
    c.query(
      `SELECT CASE WHEN c.user_id = public.app_current_user_id() THEN 'owner' ELSE cm.role END AS role
       FROM collections c
       LEFT JOIN collection_members cm ON cm.collection_id = c.id AND cm.user_id = public.app_current_user_id()
       WHERE c.id = $1
         AND (c.user_id = public.app_current_user_id() OR cm.user_id = public.app_current_user_id())`,
      [collectionId],
    ).then((r) => (r.rows[0]?.role as 'owner' | 'editor' | 'viewer' | undefined) ?? null),
  );
  return role;
}

/** GET /data/collection_items?collection_id=eq.<id> — readable by owner+members. */
router.get(
  '/collection_items',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const raw = req.query.collection_id;
    const collectionId = typeof raw === 'string' ? raw.replace(/^eq\./, '') : '';
    if (!collectionId) throw new ApiError(400, 'collection_id is required');
    const role = await memberRole(collectionId, req.user!.id);
    if (!role) throw new ApiError(403, 'You do not have access to this collection');
    const rows = await withUser(req.user!.id, (c) =>
      c.query(
        'SELECT id, collection_id, post_id, reel_id, added_at FROM collection_items WHERE collection_id = $1 ORDER BY added_at DESC',
        [collectionId],
      ).then((r) => r.rows),
    );
    res.json(rows);
  }),
);

router.post(
  '/collection-items',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { collection_id, post_id = null, reel_id = null } = req.body || {};
    if (!collection_id) throw new ApiError(400, 'collection_id is required');
    const role = await memberRole(collection_id, req.user!.id);
    if (role !== 'owner' && role !== 'editor') {
      throw new ApiError(403, 'Only the collection owner or an editor can add items');
    }
    const row = await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO collection_items (collection_id, post_id, reel_id, added_at)
         VALUES ($1, $2, $3, now()) RETURNING *`,
        [collection_id, post_id, reel_id],
      ).then((r) => r.rows[0]),
    );
    res.json(row);
  }),
);

router.delete(
  '/collection-items/:itemId',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const item = await withUser(req.user!.id, (c) =>
      c.query(
        `SELECT ci.collection_id FROM collection_items ci
         WHERE ci.id = $1
           AND EXISTS (
             SELECT 1 FROM collections c
             LEFT JOIN collection_members cm ON cm.collection_id = c.id AND cm.user_id = public.app_current_user_id()
             WHERE c.id = ci.collection_id
               AND (c.user_id = public.app_current_user_id() OR cm.user_id = public.app_current_user_id())
           )`,
        [req.params.itemId],
      ).then((r) => r.rows[0] ?? null),
    );
    if (!item) throw new ApiError(404, 'Item not found');
    const role = await memberRole(item.collection_id, req.user!.id);
    if (role !== 'owner' && role !== 'editor') {
      throw new ApiError(403, 'Only the collection owner or an editor can remove items');
    }
    await withUser(req.user!.id, (c) =>
      c.query('DELETE FROM collection_items WHERE id = $1', [req.params.itemId]),
    );
    res.json({ ok: true });
  }),
);

export default router;
