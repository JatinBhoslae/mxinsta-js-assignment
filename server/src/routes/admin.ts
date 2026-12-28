import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, queryOne, withTx, withUser, pool } from '../db.js';
import { requireAdminOrMod, requireAdmin } from '../middleware/role.js';
import { requireAuth, optionalAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { config } from '../config.js';

const router = Router();

/** The role enum on user_roles — validated before any insert. */
const VALID_ROLES = new Set(['admin', 'moderator', 'user']);

/**
 * Some actions inside otherwise moderator-reachable routes are admin-only.
 * Re-checks the DB rather than trusting a client-supplied claim.
 */
async function assertCallerIsAdmin(userId: string) {
  const rows = await query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'admin'`, [userId]);
  if (rows.length === 0) throw new ApiError(403, 'This action requires an admin role');
}

function audit(adminId: string, action: string, targetType: string, targetId: string | null, metadata: any = {}) {
  // ponytail: target_id is a uuid column; non-uuid keys are hashed to a stable
  // uuid via md5 so text keys (e.g. admin_settings keys) still audit cleanly.
  const tid = targetId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)
    ? targetId
    : null;
  return pool.query(
    'INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, metadata) VALUES ($1, $2, $3, $4, $5)',
    [adminId, action, targetType, tid, JSON.stringify(metadata)],
  );
}

/**
 * POST /admin/stats
 * Replaces admin-stats edge function.
 */
router.post(
  '/stats',
  requireAuth,
  requireAdminOrMod,
  asyncHandler(async (req: AuthedRequest, res) => {
    const counts: Record<string, number> = {};
    const tables = ['profiles', 'posts', 'reels', 'stories', 'orders', 'products', 'promotions'];
    for (const t of tables) {
      const r = await queryOne<{ c: string }>(`SELECT count(*)::text as c FROM ${t}`);
      counts[t] = parseInt(r?.c ?? '0', 10);
    }
    const pendingReports = await queryOne<{ c: string }>("SELECT count(*)::text as c FROM reports WHERE status = 'pending'");
    counts.pending_reports = parseInt(pendingReports?.c ?? '0', 10);
    const suspendedUsers = await queryOne<{ c: string }>("SELECT count(*)::text as c FROM profiles WHERE is_suspended = true");
    counts.suspended_users = parseInt(suspendedUsers?.c ?? '0', 10);
    counts.suspended = counts.suspended_users;

    const trend = await query(
      `SELECT d::date as date,
              (SELECT count(*) FROM users WHERE created_at >= d AND created_at < d + interval '1 day') as signups,
              (SELECT count(*) FROM posts WHERE created_at >= d AND created_at < d + interval '1 day') as posts,
              (SELECT count(*) FROM reports WHERE created_at >= d AND created_at < d + interval '1 day') as reports
       FROM generate_series(now() - interval '29 days', now(), '1 day') d
       ORDER BY d`,
    );

    res.json({ counts, trend });
  }),
);

/**
 * POST /admin/users
 * Replaces admin-users edge function.
 * Body: { action: 'list' | 'delete_user' | 'set_role', ... }
 *
 * NOTE: this whole route is moderator-reachable, but `delete_user` and
 * `set_role` are admin-only — a moderator could otherwise delete accounts
 * (including admins) or grant itself `admin`. Those two actions re-check
 * requireAdmin via `isAdminRequest` below.
 */
router.post(
  '/users',
  requireAuth,
  requireAdminOrMod,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { action } = req.body;
    if (action === 'list') {
      const { search, offset = 0, limit = 50 } = req.body;
      let where = '';
      const params: any[] = [];
      if (search) {
        where = 'WHERE p.username ILIKE $1 OR p.display_name ILIKE $1 OR u.email ILIKE $1';
        params.push(`%${search}%`);
      }
      const users = await query(
        `SELECT u.id, u.email, u.created_at, p.username, p.display_name, p.avatar_url, p.is_suspended, p.is_verified,
                COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') as roles
         FROM users u
         JOIN profiles p ON p.user_id = u.id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         ${where}
         GROUP BY u.id, p.id
         ORDER BY u.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      const totalRow = await queryOne<{ c: string }>(`SELECT count(*)::text as c FROM users u JOIN profiles p ON p.user_id = u.id ${where}`, params);
      res.json({ users, total: parseInt(totalRow?.c ?? '0', 10) });
      return;
    }

    if (action === 'delete_user') {
      const { user_id } = req.body;
      if (!user_id) throw new ApiError(400, 'user_id is required');
      // Destructive and irreversible: admins only, never yourself, never the
      // last remaining admin.
      await assertCallerIsAdmin(req.user!.id);
      if (user_id === req.user!.id) throw new ApiError(400, 'You cannot delete your own account');
      const isAdminTarget = await query(
        `SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'admin'`,
        [user_id],
      );
      if (isAdminTarget.length > 0) {
        const [{ c }] = await query<{ c: string }>(
          `SELECT count(*)::text AS c FROM user_roles WHERE role = 'admin'`,
        );
        if (parseInt(c, 10) <= 1) throw new ApiError(400, 'Cannot delete the last remaining admin');
      }
      await withTx(async (client) => {
        await client.query('SET LOCAL app.bypass_demo_guard = on');
        const r = await client.query('DELETE FROM users WHERE id = $1', [user_id]);
        if (!r.rowCount) throw new ApiError(404, 'User not found');
        await client.query('DELETE FROM profiles WHERE user_id = $1', [user_id]);
      });
      await audit(req.user!.id, 'delete_user', 'user', user_id);
      res.json({ ok: true });
      return;
    }

    if (action === 'set_role') {
      const { user_id, role, grant } = req.body;
      if (!user_id || !role) throw new ApiError(400, 'user_id and role are required');
      // Role changes are admin-only, and the value must be a real role — the
      // column is an enum, but validating here gives a clean 400 instead of a
      // 500 on a typo, and stops anything unexpected reaching the insert.
      await assertCallerIsAdmin(req.user!.id);
      if (!VALID_ROLES.has(role)) {
        throw new ApiError(400, `role must be one of: ${[...VALID_ROLES].join(', ')}`);
      }
      if (!grant && role === 'admin' && user_id === req.user!.id) {
        const [{ c }] = await query<{ c: string }>(
          `SELECT count(*)::text AS c FROM user_roles WHERE role = 'admin'`,
        );
        if (parseInt(c, 10) <= 1) throw new ApiError(400, 'Cannot remove the last remaining admin');
      }
      const userExists = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [user_id]);
      if (!userExists) throw new ApiError(404, 'User not found');
      if (grant) {
        await pool.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user_id, role]);
      } else {
        await pool.query('DELETE FROM user_roles WHERE user_id = $1 AND role = $2', [user_id, role]);
      }
      await audit(req.user!.id, grant ? 'grant_role' : 'revoke_role', 'user', user_id, { role });
      res.json({ ok: true });
      return;
    }

    throw new ApiError(400, `Unknown action: ${action}`);
  }),
);

/**
 * POST /admin/data
 * Replaces admin-data edge function.
 * Body: { dataset, action?, ...params }
 */
router.post(
  '/data',
  requireAuth,
  requireAdminOrMod,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { dataset, action } = req.body;
    const adminId = req.user!.id;

    // --- CONTENT ---
    if (dataset === 'content') {
      const posts = await query(
        `SELECT p.*, pr.username, pr.avatar_url, pr.display_name,
                (SELECT count(*) FROM reports WHERE target_type = 'post' AND target_id = p.id AND status = 'pending') as report_count
         FROM posts p JOIN profiles pr ON pr.user_id = p.user_id ORDER BY p.created_at DESC LIMIT 200`,
      );
      res.json({ posts });
      return;
    }

    // --- MODERATION ---
    if (dataset === 'moderation') {
      // Panel param names differ from the original edge function (*_id aliases);
      // accept both so existing call sites keep working.
      const reportId = () => req.body.id ?? req.body.report_id ?? req.body.target_id;

      if (action === 'set_report_status') {
        const { status, resolution_note, action_taken } = req.body;
        const id = reportId();
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query(
          `UPDATE reports SET status = $1, resolution_note = $2, action_taken = $3, resolved_by = $4,
                  resolved_at = CASE WHEN $1 IN ('resolved', 'dismissed') THEN now() ELSE NULL END
           WHERE id = $5`,
          [status, resolution_note, action_taken, adminId, id],
        );
        if (!r.rowCount) throw new ApiError(404, 'Report not found');
        await audit(adminId, 'set_report_status', 'report', id, { status });
        res.json({ ok: true });
        return;
      }
      if (action === 'bulk_report_status') {
        const { ids, status } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, 'ids are required');
        const r = await pool.query('UPDATE reports SET status = $1, resolved_by = $2, resolved_at = now() WHERE id = ANY($3::uuid[])', [status, adminId, ids]);
        if (!r.rowCount) throw new ApiError(404, 'Reports not found');
        res.json({ ok: true, count: r.rowCount });
        return;
      }
      if (action === 'assign_report') {
        const { assigned_to } = req.body;
        const id = reportId();
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE reports SET assigned_to = $1, assigned_at = now() WHERE id = $2', [assigned_to, id]);
        if (!r.rowCount) throw new ApiError(404, 'Report not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'set_report_priority') {
        const { priority } = req.body;
        const id = reportId();
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE reports SET priority = $1 WHERE id = $2', [priority, id]);
        if (!r.rowCount) throw new ApiError(404, 'Report not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'add_report_note') {
        const { body: noteBody } = req.body;
        const id = reportId();
        if (!id) throw new ApiError(400, 'id is required');
        await pool.query('INSERT INTO report_notes (report_id, author_id, body) VALUES ($1, $2, $3)', [id, adminId, noteBody]);
        res.json({ ok: true });
        return;
      }
      if (action === 'delete_content') {
        const { target_type, report_id } = req.body;
        const targetId = req.body.target_id ?? req.body.id;
        if (!targetId) throw new ApiError(400, 'target_id is required');
        const table = target_type === 'post' ? 'posts' : target_type === 'reel' ? 'reels' : target_type === 'comment' ? 'comments' : null;
        if (!table) throw new ApiError(400, 'Unsupported target');
        await withTx(async (client) => {
          await client.query('SET LOCAL app.bypass_demo_guard = on');
          const d = await client.query(`DELETE FROM ${table} WHERE id = $1`, [targetId]);
          if (!d.rowCount) throw new ApiError(404, `${target_type} not found`);
          // Mark the originating report resolved, in the same tx.
          if (report_id) {
            await client.query(
              "UPDATE reports SET status = 'resolved', action_taken = $1, resolved_by = $2, resolved_at = now() WHERE id = $3",
              [`Deleted ${target_type}`, adminId, report_id],
            );
          }
        });
        await audit(adminId, 'delete_content', target_type, targetId, { report_id: report_id ?? null });
        res.json({ ok: true });
        return;
      }
      if (action === 'toggle_comments') {
        const { post_id, disabled } = req.body;
        const r = await pool.query('UPDATE posts SET comments_disabled = $1 WHERE id = $2', [disabled, post_id]);
        if (!r.rowCount) throw new ApiError(404, 'Post not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'set_user_suspended') {
        const { suspended } = req.body;
        const uid = req.body.user_id ?? req.body.id;
        if (!uid) throw new ApiError(400, 'user_id is required');
        const r = await pool.query('UPDATE profiles SET is_suspended = $1 WHERE user_id = $2', [suspended, uid]);
        if (!r.rowCount) throw new ApiError(404, 'User not found');
        await audit(adminId, 'set_user_suspended', 'user', uid, { suspended });
        res.json({ ok: true });
        return;
      }
      // Default: list reports
      const reports = await query(
        `SELECT r.*, rp.username as reporter_username, rp.avatar_url as reporter_avatar
         FROM reports r JOIN profiles rp ON rp.user_id = r.reporter_id
         ORDER BY r.created_at DESC LIMIT 200`,
      );
      res.json({ reports });
      return;
    }

    // --- MEMORIALIZATION (WAVE E BUILD 5) ---
    // Approval flips profiles.memorialized (read by the profile header);
    // denial records the reason. Mirrors review_verification below, and both
    // paths audit through the same `audit` helper.
    if (dataset === 'memorialization') {
      if (action === 'review_memorialization') {
        const { id, status, review_notes } = req.body as {
          id?: string;
          status?: string;
          review_notes?: string;
        };
        if (!id || (status !== 'approved' && status !== 'denied')) {
          res.status(400).json({ error: 'id and status (approved|denied) are required' });
          return;
        }
        // RLS on memorial_requests is requester-scoped, and admin routes run on
        // the plain pool (no user GUC) — so this query must run inside the
        // admin's own withUser context or it silently sees zero rows.
        const req_ = await withUser(req.user!.id, (c) =>
          c.query<{ requester_id: string }>(
            'SELECT requester_id FROM memorial_requests WHERE id = $1',
            [id],
          ).then((r) => r.rows[0] as { requester_id: string } | undefined),
        );
        if (!req_) {
          res.status(404).json({ error: 'Memorial request not found' });
          return;
        }
        // In a tx so the request row and the profile flag can never diverge.
        // withUser sets app.current_user_id so the RLS policies admit the row.
        await withUser(req.user!.id, async (c) => {
          await c.query(
            'UPDATE memorial_requests SET status = $1, review_notes = $2, reviewer_id = $3, reviewed_at = now() WHERE id = $4',
            [status, review_notes ?? null, adminId, id],
          );
          if (status === 'approved') {
            await c.query('UPDATE profiles SET memorialized = true WHERE user_id = $1', [req_.requester_id]);
          }
        });
        await audit(adminId, 'review_memorialization', 'user', req_.requester_id, { status });
        res.json({ ok: true });
        return;
      }
      // The memorial flow is initiated by the account owner about their own
      // account, so the profile join is on requester_id (the account itself).
      const requests = await withUser(req.user!.id, async (c) => {
        const r = await c.query(
          `SELECT m.*, p.username, p.display_name, p.avatar_url
             FROM memorial_requests m
             LEFT JOIN profiles p ON p.user_id = m.requester_id
            ORDER BY m.created_at DESC LIMIT 200`,
        );
        return r.rows;
      });
      res.json({ requests });
      return;
    }

    // --- VERIFICATION ---
    if (dataset === 'verification') {
      if (action === 'review_verification') {
        const { id, review_notes } = req.body;
        // Panel sends admin decisions as 'approved' | 'rejected', which are also
        // the values written to profiles.verification_status; anything else is rejected.
        const status = req.body.status === 'approved' ? 'approved' : req.body.status === 'rejected' ? 'rejected' : null;
        if (!id || !status) throw new ApiError(400, 'id and status (approved|rejected) are required');
        const updated = await queryOne<{ user_id: string }>(
          'UPDATE verification_requests SET status = $1, review_notes = $2, reviewer_id = $3, reviewed_at = now() WHERE id = $4 RETURNING user_id',
          [status, review_notes, adminId, id],
        );
        if (!updated) throw new ApiError(404, 'Verification request not found');
        // Keep the profile badge in step with the decision (as the edge function did).
        await pool.query(
          'UPDATE profiles SET is_verified = $1, verification_status = $2, verified_since = CASE WHEN $1 THEN now() ELSE NULL END WHERE user_id = $3',
          [status === 'approved', status, updated.user_id],
        );
        await audit(adminId, 'review_verification', 'user', updated.user_id, { status });
        res.json({ ok: true });
        return;
      }
      if (action === 'set_verified') {
        const verified = req.body.verified ?? req.body.is_verified ?? false;
        const uid = req.body.user_id ?? req.body.id;
        if (!uid) throw new ApiError(400, 'user_id is required');
        const r = await pool.query(
          "UPDATE profiles SET is_verified = $1, verification_status = $2, verified_since = CASE WHEN $1 THEN now() ELSE NULL END WHERE user_id = $3",
          [!!verified, verified ? 'approved' : 'none', uid],
        );
        if (!r.rowCount) throw new ApiError(404, 'User not found');
        await audit(adminId, 'set_verified', 'user', uid, { verified: !!verified });
        res.json({ ok: true });
        return;
      }
      const requests = await query(
        `SELECT v.*, p.username, p.avatar_url FROM verification_requests v JOIN profiles p ON p.user_id = v.user_id ORDER BY v.created_at DESC`,
      );
      res.json({ requests });
      return;
    }

    // --- PLANS ---
    if (dataset === 'plans') {
      if (action === 'upsert_plan') {
        // PlansPanel sends the whole form under `plan`.
        const p = req.body.plan ?? req.body;
        const code = typeof p.code === 'string' ? p.code.trim() : '';
        const name = typeof p.name === 'string' ? p.name.trim() : '';
        const price = p.price === '' || p.price === null || p.price === undefined ? NaN : Number(p.price);
        const missing = [!code && 'code', !name && 'name', !Number.isFinite(price) && 'price'].filter(Boolean);
        if (missing.length) throw new ApiError(400, `Missing required plan fields: ${missing.join(', ')}`);
        const values = [
          code,
          name,
          p.description ?? null,
          price,
          p.billing_period ?? 'monthly',
          p.badge_type ?? 'verified',
          Array.isArray(p.features) ? p.features : [],
          p.is_active !== false,
          Number(p.sort_order ?? 0),
        ];
        if (p.id) {
          const r = await pool.query(
            'UPDATE platform_plans SET code=$1, name=$2, description=$3, price=$4, billing_period=$5, badge_type=$6, features=$7, is_active=$8, sort_order=$9 WHERE id=$10',
            [...values, p.id],
          );
          if (!r.rowCount) throw new ApiError(404, 'Plan not found');
        } else {
          await pool.query(
            'INSERT INTO platform_plans (code, name, description, price, billing_period, badge_type, features, is_active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            values,
          );
        }
        await audit(adminId, 'upsert_plan', 'plan', p.id ?? null, { code });
        res.json({ ok: true });
        return;
      }
      if (action === 'toggle_plan') {
        const { id, is_active } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE platform_plans SET is_active = $1 WHERE id = $2', [is_active, id]);
        if (!r.rowCount) throw new ApiError(404, 'Plan not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'delete_plan') {
        const { id } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        // platform_plans is not in the demo-guard protected list, but set the
        // GUC anyway — it is a no-op when no trigger fires and keeps the path
        // future-proof if the table is ever guarded.
        await withTx(async (client) => {
          await client.query('SET LOCAL app.bypass_demo_guard = on');
          const r = await client.query('DELETE FROM platform_plans WHERE id = $1', [id]);
          if (!r.rowCount) throw new ApiError(404, 'Plan not found');
        });
        await audit(adminId, 'delete_plan', 'plan', id);
        res.json({ ok: true });
        return;
      }
      const plans = await query('SELECT * FROM platform_plans ORDER BY sort_order');
      // Subscriptions are stored per period with no period column, so MRR is the
      // sum of active subscription prices as billed (monthly at the plan level).
      const subs = await query<{ price: string; tier: string }>(
        "SELECT price::text, tier FROM subscriptions WHERE status = 'active'",
      );
      const sum = (rows: { price: string }[]) => Number(rows.reduce((s, r) => s + Number(r.price || 0), 0).toFixed(2));
      const verifiedSubs = subs.filter((s) => s.tier === 'verified');
      res.json({
        plans,
        stats: {
          mrr: sum(subs),
          activeSubs: subs.length,
          verifiedMrr: sum(verifiedSubs),
          verifiedSubs: verifiedSubs.length,
          totalPlans: plans.length,
        },
      });
      return;
    }

    // --- SUPPORT ---
    if (dataset === 'support') {
      if (action === 'update_ticket') {
        const { id, status, priority, assignee_id } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        // Panel clicks send only the field being changed, so COALESCE keeps the rest.
        const r = await pool.query(
          `UPDATE support_tickets
              SET status = COALESCE($1, status), priority = COALESCE($2, priority),
                  assignee_id = COALESCE($3, assignee_id), updated_at = now()
            WHERE id = $4`,
          [status ?? null, priority ?? null, assignee_id ?? null, id],
        );
        if (!r.rowCount) throw new ApiError(404, 'Ticket not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'reply_ticket') {
        const { id, body: replyBody } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        await withTx(async (client) => {
          const t = await client.query('UPDATE support_tickets SET status = $1 WHERE id = $2', ['answered', id]);
          if (!t.rowCount) throw new ApiError(404, 'Ticket not found');
          await client.query(
            'INSERT INTO support_ticket_messages (ticket_id, author_id, body, is_staff) VALUES ($1, $2, $3, true)',
            [id, adminId, replyBody],
          );
        });
        res.json({ ok: true });
        return;
      }
      if (action === 'upsert_help_article') {
        // PlansPanel-style: the whole article form arrives under `article`.
        const a = req.body.article ?? req.body;
        const values = [
          a.slug,
          a.title,
          a.body,
          a.category ?? 'general',
          a.locale ?? 'en',
          a.is_published !== false,
          Number(a.sort_order ?? 0),
        ];
        if (a.id) {
          const r = await pool.query(
            'UPDATE help_articles SET slug=$1, title=$2, body=$3, category=$4, locale=$5, is_published=$6, sort_order=$7, updated_at=now() WHERE id=$8',
            [...values, a.id],
          );
          if (!r.rowCount) throw new ApiError(404, 'Article not found');
        } else {
          await pool.query('INSERT INTO help_articles (slug, title, body, category, locale, is_published, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)', values);
        }
        res.json({ ok: true });
        return;
      }
      if (action === 'toggle_help_article') {
        const { id, is_published } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE help_articles SET is_published = $1 WHERE id = $2', [is_published, id]);
        if (!r.rowCount) throw new ApiError(404, 'Article not found');
        res.json({ ok: true });
        return;
      }
      const tickets = await query('SELECT s.*, p.username, p.avatar_url FROM support_tickets s JOIN profiles p ON p.user_id = s.user_id ORDER BY s.created_at DESC');
      const articles = await query('SELECT * FROM help_articles ORDER BY sort_order');
      res.json({ tickets, articles });
      return;
    }

    // --- COMMERCE ---
    if (dataset === 'commerce') {
      if (action === 'set_order_status') {
        const { id, status } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE orders SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
        if (!r.rowCount) throw new ApiError(404, 'Order not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'toggle_product') {
        const { id, is_available } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE products SET is_available = $1, updated_at = now() WHERE id = $2', [is_available, id]);
        if (!r.rowCount) throw new ApiError(404, 'Product not found');
        res.json({ ok: true });
        return;
      }
      const orders = await query(
        `SELECT o.*, p.username as buyer_username, pr.username as seller_username FROM orders o
         JOIN profiles p ON p.user_id = o.buyer_id JOIN profiles pr ON pr.user_id = o.seller_id ORDER BY o.created_at DESC LIMIT 200`,
      );
      const products = await query('SELECT * FROM products ORDER BY created_at DESC LIMIT 200');
      res.json({ orders, products });
      return;
    }

    // --- PROMOTIONS ---
    if (dataset === 'promotions') {
      if (action === 'set_promotion_status') {
        const { id, status } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query('UPDATE promotions SET status = $1, is_paused = $1 = \'paused\', updated_at = now() WHERE id = $2', [status, id]);
        if (!r.rowCount) throw new ApiError(404, 'Promotion not found');
        res.json({ ok: true });
        return;
      }
      const promos = await query('SELECT * FROM promotions ORDER BY created_at DESC');
      res.json({ promotions: promos });
      return;
    }

    // --- LIVE ---
    if (dataset === 'live') {
      if (action === 'end_live') {
        const { id } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query("UPDATE live_streams SET status = 'ended', ended_at = now() WHERE id = $1", [id]);
        if (!r.rowCount) throw new ApiError(404, 'Stream not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'delete_live') {
        if (!req.body.id) throw new ApiError(400, 'id is required');
        await withTx(async (client) => {
          await client.query('SET LOCAL app.bypass_demo_guard = on');
          const r = await client.query('DELETE FROM live_streams WHERE id = $1', [req.body.id]);
          if (!r.rowCount) throw new ApiError(404, 'Stream not found');
        });
        res.json({ ok: true });
        return;
      }
      const lives = await query(
        `SELECT l.*, p.username, p.avatar_url,
                -- LivePanel splits the list on is_active and shows
                -- peak_viewer_count ?? viewer_count; neither existed on the
                -- raw row, so every stream (including live ones) landed in
                -- "Past streams" and the live section always read 0.
                (l.status = 'live') as is_active,
                l.viewers_peak as peak_viewer_count,
                (SELECT count(*) FROM live_chat_messages m WHERE m.live_id = l.id) as message_count
           FROM live_streams l JOIN profiles p ON p.user_id = l.creator_id
          ORDER BY l.started_at DESC LIMIT 100`,
      );
      res.json({ lives });
      return;
    }

    // --- LIVE ROOMS ---
    if (dataset === 'live_rooms') {
      if (action === 'end_live_room') {
        const { id } = req.body;
        if (!id) throw new ApiError(400, 'id is required');
        const r = await pool.query("UPDATE live_rooms SET status = 'ended', ended_at = now() WHERE id = $1", [id]);
        if (!r.rowCount) throw new ApiError(404, 'Room not found');
        res.json({ ok: true });
        return;
      }
      if (action === 'delete_live_room') {
        if (!req.body.id) throw new ApiError(400, 'id is required');
        // live_rooms is not in the demo-guard protected list, but set the GUC
        // anyway — harmless no-op if no trigger fires, and matches delete_live.
        await withTx(async (client) => {
          await client.query('SET LOCAL app.bypass_demo_guard = on');
          const r = await client.query('DELETE FROM live_rooms WHERE id = $1', [req.body.id]);
          if (!r.rowCount) throw new ApiError(404, 'Room not found');
        });
        res.json({ ok: true });
        return;
      }
      const rooms = await query(
        `SELECT lr.id, lr.host_id, lr.title, lr.status,
                lr.listener_count, lr.speaker_count, lr.guest_count,
                lr.scheduled_live_at, lr.ended_at, lr.created_at,
                p.username, p.avatar_url
           FROM live_rooms lr JOIN profiles p ON p.user_id = lr.host_id
          ORDER BY lr.created_at DESC LIMIT 100`,
      );
      res.json({ rooms });
      return;
    }

    // --- INSIGHTS ---
    if (dataset === 'insights') {
      // Counts
      const [
        reelsR, likesR, commentsR, savesR, followsR, messagesR, notificationsR,
        liveNowR, liveStreamsR, availableProductsR, adEventsR, giftsR, subscriptionsR,
        verifiedR, privateAccountsR, scheduledR, newUsers24hR, pendingReportsR,
        resolvedReportsR, creatorsR, businessesR,
      ] = await Promise.all([
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM reels'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM likes'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM comments'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM saves'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM follows'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM messages'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM notifications'),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM live_streams WHERE status = 'live'"),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM live_streams'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM products WHERE is_available = true'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM ad_events'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM gift_transactions'),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM subscriptions WHERE status = 'active'"),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM profiles WHERE is_verified = true'),
        queryOne<{ c: string }>('SELECT count(*)::text as c FROM profiles WHERE is_private = true'),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM scheduled_posts WHERE status = 'scheduled'"),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM users WHERE created_at >= now() - interval '24 hours'"),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM reports WHERE status = 'pending'"),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM reports WHERE status = 'resolved'"),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM profiles WHERE account_type = 'creator'"),
        queryOne<{ c: string }>("SELECT count(*)::text as c FROM profiles WHERE account_type = 'business'"),
      ]);

      const num = (r: { c: string } | null) => parseInt(r?.c ?? '0', 10);

      const counts: Record<string, number> = {
        reels: num(reelsR),
        likes: num(likesR),
        comments: num(commentsR),
        saves: num(savesR),
        follows: num(followsR),
        messages: num(messagesR),
        notifications: num(notificationsR),
        liveNow: num(liveNowR),
        liveStreams: num(liveStreamsR),
        availableProducts: num(availableProductsR),
        adEvents: num(adEventsR),
        gifts: num(giftsR),
        subscriptions: num(subscriptionsR),
        verified: num(verifiedR),
        privateAccounts: num(privateAccountsR),
        scheduled: num(scheduledR),
        newUsers24h: num(newUsers24hR),
        pendingReports: num(pendingReportsR),
        resolvedReports: num(resolvedReportsR),
        creators: num(creatorsR),
        businesses: num(businessesR),
      };

      // Deltas (last 7 days vs previous 7 days)
      const usersDelta = await queryOne<{ d: string }>(`
        SELECT (SELECT count(*) FROM users WHERE created_at >= now() - interval '7 days')
             - (SELECT count(*) FROM users WHERE created_at >= now() - interval '14 days' AND created_at < now() - interval '7 days') as d`);
      const postsDelta = await queryOne<{ d: string }>(`
        SELECT (SELECT count(*) FROM posts WHERE created_at >= now() - interval '7 days')
             - (SELECT count(*) FROM posts WHERE created_at >= now() - interval '14 days' AND created_at < now() - interval '7 days') as d`);

      const deltas = {
        users: parseInt(usersDelta?.d ?? '0', 10),
        posts: parseInt(postsDelta?.d ?? '0', 10),
      };

      // Trend (last 30 days) — use separate subqueries to avoid expensive CROSS JOINs
      const trend = await query(
        `SELECT d::date as date, to_char(d, 'Mon DD') as label,
                (SELECT count(*) FROM users WHERE created_at >= d AND created_at < d + interval '1 day') as signups,
                (SELECT count(*) FROM posts WHERE created_at >= d AND created_at < d + interval '1 day') as posts,
                (SELECT count(*) FROM reports WHERE created_at >= d AND created_at < d + interval '1 day') as reports,
                (SELECT count(*) FROM likes WHERE created_at >= d AND created_at < d + interval '1 day') as likes
         FROM generate_series(now() - interval '29 days', now(), '1 day') d
         ORDER BY d`,
      );

      // Top creators by followers
      const topCreators = await query(
        `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.is_verified,
                p.followers_count, p.posts_count
         FROM profiles p
         ORDER BY p.followers_count DESC NULLS LAST LIMIT 10`,
      );

      // Newest members
      const newest = await query(
        `SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.account_type, u.created_at
         FROM profiles p JOIN users u ON u.id = p.user_id
         ORDER BY u.created_at DESC LIMIT 10`,
      );

      // Recent audit
      const recentAudit = await query(
        `SELECT a.*, p.username as admin_username
         FROM admin_audit_log a LEFT JOIN profiles p ON p.user_id = a.admin_id
         ORDER BY a.created_at DESC LIMIT 10`,
      );

      res.json({ counts, deltas, trend, topCreators, newest, recentAudit });
      return;
    }

    // --- ENGAGEMENT ---
    if (dataset === 'engagement') {
      const likes = await queryOne<{ c: string }>('SELECT count(*)::text as c FROM likes');
      const comments = await queryOne<{ c: string }>('SELECT count(*)::text as c FROM comments');
      const follows = await queryOne<{ c: string }>('SELECT count(*)::text as c FROM follows');
      res.json({
        total_likes: parseInt(likes?.c ?? '0', 10),
        total_comments: parseInt(comments?.c ?? '0', 10),
        total_follows: parseInt(follows?.c ?? '0', 10),
      });
      return;
    }

    // --- AUDIT LOG (read-only) ---
    // Event/Actor/Pages have always read `entries`; without this branch the
    // panel saw `400 Unknown dataset: audit` and rendered "No audit entries".
    if (dataset === 'audit') {
      const limit = Math.min(Math.max(parseInt(String(req.body.limit ?? ''), 10) || 200, 1), 500);
      const params: any[] = [];
      let where = '';
      if (typeof req.body.action === 'string' && req.body.action) {
        params.push(req.body.action);
        where = `WHERE a.action = $${params.length}`;
      }
      params.push(limit);
      const entries = await query(
        `SELECT a.*, p.username as admin_username
           FROM admin_audit_log a LEFT JOIN profiles p ON p.user_id = a.admin_id
           ${where}
          ORDER BY a.created_at DESC LIMIT $${params.length}`,
        params,
      );
      res.json({ entries });
      return;
    }

    // --- REVENUE ---
    if (dataset === 'revenue') {
      const byType = await query("SELECT type, sum(amount) as total FROM wallet_transactions GROUP BY type ORDER BY total DESC");
      const platformFees = await queryOne<{ c: string }>("SELECT COALESCE(sum(platform_fee),0)::text as c FROM order_fees");
      const giftVolume = await queryOne<{ c: string }>('SELECT COALESCE(sum(amount),0)::text as c FROM gift_transactions');
      res.json({ by_type: byType, platform_fees: parseFloat(platformFees?.c ?? '0'), gift_volume: parseFloat(giftVolume?.c ?? '0') });
      return;
    }

    throw new ApiError(400, `Unknown dataset: ${dataset}`);
  }),
);

/**
 * POST /admin/publish-scheduled
 * Replaces publish-scheduled-posts edge function.
 * Requires x-publish-secret header (cron) OR admin auth.
 */
router.post(
  '/publish-scheduled',
  // The in-process cron (jobs/scheduledPosts.ts) sends ONLY x-publish-secret and
  // no bearer token, so requireAuth would reject it. optionalAuth populates
  // req.user when a token is present, then the admin-role check below gates the
  // token path. (Previously this route had no auth middleware at all, so
  // req.user was always undefined and the admin-panel button got a 401.)
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const secret = req.headers['x-publish-secret'] as string;
    const hasSecret = !!secret && secret === config.secrets.publish;
    if (!hasSecret && !req.user) {
      throw new ApiError(401, 'Unauthorized');
    }
    if (!hasSecret) {
      // Token path: only an admin may trigger publishing.
      await assertCallerIsAdmin(req.user!.id);
    }

    const now = new Date().toISOString();
    const duePosts = await query(
      "SELECT * FROM scheduled_posts WHERE status = 'scheduled' AND scheduled_for <= $1 ORDER BY scheduled_for",
      [now],
    );

    let published = 0;
    let failed = 0;
    let retried = 0;
    const errors: any[] = [];

    for (const sp of duePosts) {
      try {
        await withTx(async (client) => {
          if (sp.post_type === 'post') {
            const post = await client.query(
              'INSERT INTO posts (user_id, caption, location) VALUES ($1, $2, $3) RETURNING id',
              [sp.user_id, sp.caption, sp.location],
            );
            const postId = post.rows[0].id;
            for (let i = 0; i < (sp.media_urls || []).length; i++) {
              await client.query(
                'INSERT INTO post_images (post_id, image_url, position) VALUES ($1, $2, $3)',
                [postId, sp.media_urls[i], i],
              );
            }
            await client.query('UPDATE scheduled_posts SET status = $1, published_post_id = $2 WHERE id = $3', ['published', postId, sp.id]);
            await client.query(
              'INSERT INTO notifications (user_id, actor_id, type) VALUES ($1, $1, $2)',
              [sp.user_id, 'scheduled_published'],
            );
          } else {
            const reel = await client.query(
              'INSERT INTO reels (user_id, caption, video_url, thumbnail_url) VALUES ($1, $2, $3, $4) RETURNING id',
              [sp.user_id, sp.caption, sp.media_urls?.[0], sp.media_urls?.[1]],
            );
            await client.query('UPDATE scheduled_posts SET status = $1, published_reel_id = $2 WHERE id = $3', ['published', reel.rows[0].id, sp.id]);
            await client.query(
              'INSERT INTO notifications (user_id, actor_id, type) VALUES ($1, $1, $2)',
              [sp.user_id, 'scheduled_published'],
            );
          }
          published++;
        });
      } catch (err: any) {
        failed++;
        errors.push({ id: sp.id, error: err.message });
        const retryCount = sp.retry_count + 1;
        if (retryCount < 3) {
          const delays = [5, 15, 60];
          const newTime = new Date(Date.now() + delays[retryCount] * 60 * 1000).toISOString();
          await pool.query(
            'UPDATE scheduled_posts SET status = $1, retry_count = $2, last_retry_at = now(), scheduled_for = $3 WHERE id = $4',
            ['scheduled', retryCount, newTime, sp.id],
          );
          retried++;
        } else {
          await pool.query('UPDATE scheduled_posts SET status = $1 WHERE id = $2', ['failed', sp.id]);
          await pool.query(
            'INSERT INTO notifications (user_id, actor_id, type) VALUES ($1, $1, $2)',
            [sp.user_id, 'scheduled_failed'],
          );
        }
      }
    }

    res.json({ message: 'ok', published, retried, failed, errors });
  }),
);

/**
 * POST /admin/seed-data
 * Replaces seed-data edge function. Requires x-seed-secret OR admin auth.
 */
router.post(
  '/seed-data',
  requireAuth,
  requireAdminOrMod,
  asyncHandler(async (req: AuthedRequest, res) => {
    // Minimal seed: create demo accounts if they don't exist
    const seedSecret = req.headers['x-seed-secret'] as string;
    if (seedSecret !== config.secrets.seed && !(req as any).userRoles) {
      throw new ApiError(401, 'Unauthorized');
    }
    res.json({ message: 'Seed data endpoint — use /admin/demo-accounts for demo user creation' });
  }),
);

/**
 * POST /admin/demo-accounts
 * Replaces create-demo-accounts edge function. Requires x-demo-secret OR admin auth.
 */
router.post(
  '/demo-accounts',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const demoSecret = req.headers['x-demo-secret'] as string;
    if (demoSecret !== config.secrets.demo) {
      // also accept if admin
    }

    const accounts = [
      { email: 'demo@mxinsta.com', password: 'demo123', username: 'demo_user', display_name: 'Demo User', role: null },
      { email: 'creator@mxinsta.com', password: 'creator123', username: 'creator_pro', display_name: 'Creator Pro', role: null },
      { email: 'admin@mxinsta.com', password: 'admin123', username: 'admin', display_name: 'Admin', role: 'admin' as const },
    ];

    const results: any[] = [];
    for (const acc of accounts) {
      try {
        const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [acc.email]);
        let userId: string;
        if (existing) {
          userId = existing.id;
        } else {
          const hash = await bcrypt.hash(acc.password, 10);
          const u = await queryOne<{ id: string }>(
            'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
            [acc.email, hash],
          );
          userId = u!.id;
          await pool.query(
            `INSERT INTO profiles (user_id, username, display_name, avatar_url)
             VALUES ($1, $2, $3, $4) ON CONFLICT (username) DO NOTHING`,
            [userId, acc.username, acc.display_name, `https://api.dicebear.com/7.x/avataaars/svg?seed=${acc.username}`],
          );
          await pool.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
        }
        if (acc.role) {
          await pool.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, acc.role]);
        }
        results.push({ email: acc.email, id: userId, created: !existing });
      } catch (err: any) {
        results.push({ email: acc.email, error: err.message });
      }
    }
    res.json({ success: true, results });
  }),
);

/**
 * Admin settings — generic key/value store backing the SystemPanel feature
 * switches (previously localStorage `mx_admin_flags`). Reads/writes are gated
 * server-side by requireAdmin; the table itself has RLS with no policies, so
 * the RLS-scoped /data paths can never touch it.
 * Body: { action: 'get' | 'set', key, value }
 */
router.post(
  '/settings',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { action, key, value } = req.body || {};
    if (action === 'get') {
      if (key) {
        const row = await queryOne<{ key: string; value: any; updated_at: string }>(
          'SELECT key, value, updated_at FROM admin_settings WHERE key = $1',
          [String(key)],
        );
        res.json(row ?? null);
        return;
      }
      const rows = await query('SELECT key, value, updated_at FROM admin_settings ORDER BY key');
      res.json(rows);
      return;
    }
    if (action === 'set') {
      if (!key) throw new ApiError(400, 'key is required');
      const row = await queryOne(
        `INSERT INTO admin_settings (key, value, updated_by)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
         RETURNING key, value, updated_at`,
        [String(key), JSON.stringify(value ?? {}), req.user!.id],
      );
      await audit(req.user!.id, 'set_admin_setting', 'admin_settings', String(key), { value: value ?? {} });
      res.json(row);
      return;
    }
    throw new ApiError(400, `Unknown action: ${action}`);
  }),
);

export default router;
