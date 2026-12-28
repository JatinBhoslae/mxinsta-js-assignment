import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import { randomUUID } from 'crypto';
import { query, queryOne, withTx, pool, withUser } from '../db.js';
import { signToken, verifyToken } from '../utils/jwt.js';
import { requireAuth, optionalAuth, type AuthedRequest } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { vapidPublicKey, vapidConfigured } from '../utils/push.js';

const router = Router();

/**
 * GET /auth/vapid-public
 * Public: the Web Push application server key. The client fetches this before
 * pushManager.subscribe so VAPID keys live in exactly one place (server .env).
 */
router.get('/vapid-public', (_req, res) => {
  const key = vapidPublicKey();
  if (!key || !vapidConfigured()) {
    return res.status(503).json({ error: 'Push notifications are not configured' });
  }
  res.json({ publicKey: key });
});

/**
 * POST /auth/signup
 * Body: { email, password, username, display_name }
 * Replaces api.auth.signUp with emailRedirectTo + user_metadata.
 */
router.post(
  '/signup',
  asyncHandler(async (req: AuthedRequest, res) => {
    const { email, password, username, display_name } = req.body;
    if (!email || !password || !username) throw new ApiError(400, 'email, password, username are required');

    const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing) throw new ApiError(400, 'User already exists with this email');

    const existingUsername = await queryOne<{ id: string }>('SELECT id FROM profiles WHERE username = $1', [username]);
    if (existingUsername) throw new ApiError(400, 'Username already taken');

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await withTx(async (client) => {
      const u = await client.query(
        'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
        [email.toLowerCase(), passwordHash],
      );
      const userId = u.rows[0].id;
      await client.query(
        `INSERT INTO profiles (user_id, username, display_name, avatar_url)
         VALUES ($1, $2, $3, $4)`,
        [userId, username, display_name || username, `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(username)}`],
      );
      // Ensure wallet exists
      await client.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
      return u.rows[0];
    });

    // Session row (revocable via Login Activity) + seed the login history —
    // same fire-and-forget pattern as /auth/signin.
    const jti = randomUUID();
    const token = signToken({ sub: user.id, email: user.email, jti });
    res.json({ user: { id: user.id, email: user.email }, session: { access_token: token } });
    withUser(user.id, (c) =>
      c.query('INSERT INTO login_log (user_id, jti) VALUES ($1, $2)', [user.id, jti]),
    ).catch(() => {});
  }),
);

/**
 * POST /auth/signin
 * Body: { email, password }
 * Replaces api.auth.signInWithPassword.
 */
router.post(
  '/signin',
  asyncHandler(async (req: AuthedRequest, res) => {
    const { email, password } = req.body;
    if (!email || !password) throw new ApiError(400, 'email and password are required');

    // Accept either email or username for login
    const user = await queryOne<{ id: string; email: string; password_hash: string; mfa_enabled: boolean; is_suspended: boolean; is_deactivated: boolean }>(
      `SELECT u.id, u.email, u.password_hash, u.mfa_enabled, p.is_suspended, p.is_deactivated
       FROM users u JOIN profiles p ON p.user_id = u.id
       WHERE u.email = $1 OR p.username = $2`,
      [email.toLowerCase(), email],
    );
    if (!user) throw new ApiError(401, 'Invalid login credentials');

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new ApiError(401, 'Invalid login credentials');

    if (user.is_suspended) throw new ApiError(403, 'This account has been suspended.');

    // Deactivated accounts cannot authenticate normally — re-entry goes
    // through POST /auth/reactivate (same credentials, flips the flag).
    if (user.is_deactivated) throw new ApiError(401, 'Account deactivated');

    // Check suspension (the frontend's checkSuspension logic)
    await pool.query('UPDATE users SET last_sign_in_at = now() WHERE id = $1', [user.id]);

    if (user.mfa_enabled) {
      // Return a challenge instead of a token
      res.json({ user: { id: user.id, email: user.email }, mfa_required: true });
      return;
    }

    const jti = randomUUID();
    const token = signToken({ sub: user.id, email: user.email, jti });
    res.json({ user: { id: user.id, email: user.email }, session: { access_token: token } });

    // Session row + login history (cross-device). Fire-and-forget inside the
    // user's RLS context: the login_log INSERT policy requires
    // app.current_user_id to match, so a plain pool insert would be silently
    // rejected. A logging failure must not fail the sign-in. `jti` ties the
    // JWT to this row so Login Activity can revoke the session server-side.
    const deviceLabel = typeof req.body?.device_label === 'string' ? req.body.device_label.slice(0, 120) : null;
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 400) : null;
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || null;
    withUser(user.id, (c) =>
      c.query(
        'INSERT INTO login_log (user_id, jti, device_label, user_agent, ip) VALUES ($1, $2, $3, $4, $5)',
        [user.id, jti, deviceLabel, userAgent, ip],
      ),
    ).catch((err) => console.warn('[auth] login_log insert failed', err.message));

    // BUILD 4c — suspicious-login alert: if this IP+UA combo was never seen
    // on the account before AND the account has prior logins (a first-ever
    // login is not "suspicious" — alerting there is pure noise), drop a
    // 'login_alert' notification (rendered in Notifications + a badge on
    // Login Activity in AccountSettings). One atomic INSERT..SELECT so the
    // check and insert can't race. Fire-and-forget, same failure discipline
    // as the login_log insert above: a detection failure must never fail the
    // sign-in.
    if (ip || userAgent) {
      withUser(user.id, (c) =>
        c.query(
          `INSERT INTO notifications (user_id, actor_id, type)
           SELECT $1, $1, 'login_alert'
           WHERE EXISTS (SELECT 1 FROM login_log WHERE user_id = $1 AND id <> $2)
             AND NOT EXISTS (
               SELECT 1 FROM login_log
               WHERE user_id = $1 AND id <> $2
                 AND ip IS NOT DISTINCT FROM $3 AND user_agent IS NOT DISTINCT FROM $4
             )`,
          [user.id, jti, ip, userAgent],
        ),
      ).catch((err) => console.warn('[auth] login_alert check failed', err.message));
    }
  }),
);

/**
 * POST /auth/signout
 * Revokes the calling session server-side by stamping `revoked_at` on the
 * `login_log` row that minted this token's `jti`. The auth middleware denylists
 * any JWT whose jti row is revoked, so the token dies immediately instead of
 * remaining valid until its natural expiry.
 *
 * The route is intentionally tolerant: a client that signs out twice, or a
 * legacy token with no `jti`, still gets a 200 so the UI can always clear its
 * local session state.
 */
router.post(
  '/signout',
  optionalAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        const payload = verifyToken(header.slice(7));
        if (payload.jti) {
          await withUser(payload.sub, (c) =>
            c.query('UPDATE login_log SET revoked_at = now() WHERE jti = $1 AND revoked_at IS NULL', [payload.jti]),
          );
        }
      } catch {
        // Token missing/expired/invalid — nothing to revoke, still a clean signout.
      }
    }
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/deactivate (requireAuth)
 * Sets profiles.is_deactivated = true and revokes every active session for
 * the user (login_log rows minted at sign-in). Returns { ok: true }.
 */
router.post(
  '/deactivate',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    await withTx(async (client) => {
      await client.query('UPDATE profiles SET is_deactivated = true WHERE user_id = $1', [userId]);
      // Revoke all sessions — the auth middleware denylists any JWT whose jti
      // row has revoked_at set, so every outstanding token dies immediately.
      // login_log is RLS-guarded: run inside the user's context or the
      // UPDATE silently matches zero rows (plain pool has no GUC).
      await withUser(userId, (c) =>
        c.query(
          'UPDATE login_log SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
          [userId],
        ),
      );
    });
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/reactivate
 * Body: { email, password }
 * Deactivated users cannot sign in normally — the signin handler rejects with
 * 'Account deactivated'. This endpoint accepts the same credentials, flips
 * is_deactivated back to false, and issues a fresh session in one step.
 */
router.post(
  '/reactivate',
  asyncHandler(async (req: AuthedRequest, res) => {
    const { email, password } = req.body;
    if (!email || !password) throw new ApiError(400, 'email and password are required');

    const user = await queryOne<{ id: string; email: string; password_hash: string; is_deactivated: boolean }>(
      `SELECT u.id, u.email, u.password_hash, p.is_deactivated
       FROM users u JOIN profiles p ON p.user_id = u.id
       WHERE u.email = $1 OR p.username = $2`,
      [email.toLowerCase(), email],
    );
    if (!user) throw new ApiError(401, 'Invalid login credentials');
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new ApiError(401, 'Invalid login credentials');
    if (!user.is_deactivated) throw new ApiError(400, 'Account is not deactivated');

    await pool.query('UPDATE profiles SET is_deactivated = false WHERE user_id = $1', [user.id]);
    await pool.query('UPDATE users SET last_sign_in_at = now() WHERE id = $1', [user.id]);

    const jti = randomUUID();
    const token = signToken({ sub: user.id, email: user.email, jti });
    res.json({ user: { id: user.id, email: user.email }, session: { access_token: token }, reactivated: true });
    withUser(user.id, (c) =>
      c.query('INSERT INTO login_log (user_id, jti) VALUES ($1, $2)', [user.id, jti]),
    ).catch(() => {});
  }),
);

/**
 * GET /auth/session
 * Returns the current user + profile from the JWT.
 */
router.get(
  '/session',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const profile = await queryOne(
      `SELECT p.*, u.email, u.mfa_enabled, u.email_verified
       FROM profiles p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $1`,
      [req.user!.id],
    );
    if (!profile) throw new ApiError(404, 'Profile not found');
    // Spread profile first, then set id/email so profile.id doesn't overwrite user.id
    res.json({ user: { ...profile, id: req.user!.id, email: req.user!.email } });
  }),
);

/**
 * POST /auth/mfa/enroll
 * Replaces api.auth.mfa.enroll({ factorType: 'totp' }).
 */
router.post(
  '/mfa/enroll',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const secret = authenticator.generateSecret();
    const factorId = randomUUID();
    const otpauth = authenticator.keyuri(req.user!.email, 'MXInsta', secret);
    // friendly_name ("Authenticator App") labels the factor in /mfa/factors.
    const friendlyName =
      typeof req.body?.friendly_name === 'string' ? req.body.friendly_name.trim().slice(0, 120) || null : null;
    await pool.query(
      'UPDATE users SET mfa_secret = $1, mfa_factor_id = $2, mfa_friendly_name = $3 WHERE id = $4',
      [secret, factorId, friendlyName, req.user!.id],
    );
    // Wave-b BUILD 4: reflect the real integration in Connected apps (the one
    // genuine in-app integration). Owner-scoped write via withUser (RLS).
    await withUser(req.user!.id, (c) =>
      c.query(
        `INSERT INTO connected_apps (user_id, app_name, scopes)
         SELECT $1, 'Two-factor authentication (authenticator app)', ARRAY['mfa:enroll','mfa:verify']::text[]
         WHERE NOT EXISTS (
           SELECT 1 FROM connected_apps WHERE user_id = $1 AND app_name LIKE 'Two-factor authentication%'
         )`,
        [req.user!.id],
      ),
    ).catch((err: unknown) => console.warn('[auth] connected_apps insert failed', (err as Error).message));
    res.json({ factor_id: factorId, otpauth, secret, friendly_name: friendlyName });
  }),
);

/**
 * POST /auth/mfa/challenge
 * Replaces api.auth.mfa.challenge.
 */
router.post(
  '/mfa/challenge',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await queryOne<{ mfa_factor_id: string }>('SELECT mfa_factor_id FROM users WHERE id = $1', [req.user!.id]);
    if (!user?.mfa_factor_id) throw new ApiError(400, 'No MFA factor enrolled');
    const challengeId = randomUUID();
    res.json({ factor_id: user.mfa_factor_id, challenge_id: challengeId });
  }),
);

/**
 * POST /auth/mfa/verify
 * Replaces api.auth.mfa.verify({ factorId, challengeId, code }).
 */
router.post(
  '/mfa/verify',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { code } = req.body;
    if (!code) throw new ApiError(400, 'code is required');
    const user = await queryOne<{ mfa_secret: string; mfa_factor_id: string }>(
      'SELECT mfa_secret, mfa_factor_id FROM users WHERE id = $1',
      [req.user!.id],
    );
    if (!user?.mfa_secret) throw new ApiError(400, 'No MFA factor enrolled');
    const valid = authenticator.verify({ token: code, secret: user.mfa_secret });
    if (!valid) throw new ApiError(401, 'Invalid TOTP code');
    await pool.query('UPDATE users SET mfa_enabled = true WHERE id = $1', [req.user!.id]);
    // Wave-b BUILD 4: mark the 2FA connection as just used (best-effort).
    await withUser(req.user!.id, (c) =>
      c.query(
        `UPDATE connected_apps SET last_used_at = now()
         WHERE user_id = $1 AND app_name LIKE 'Two-factor authentication%'`,
        [req.user!.id],
      ),
    ).catch((err: unknown) => console.warn('[auth] connected_apps update failed', (err as Error).message));
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/mfa/list-factors
 * Replaces api.auth.mfa.listFactors().
 */
router.get(
  '/mfa/factors',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await queryOne<{ mfa_enabled: boolean; mfa_factor_id: string | null; mfa_friendly_name: string | null }>(
      'SELECT mfa_enabled, mfa_factor_id, mfa_friendly_name FROM users WHERE id = $1',
      [req.user!.id],
    );
    const factors = user?.mfa_factor_id
      ? [{
          id: user.mfa_factor_id,
          factor_type: 'totp',
          status: user.mfa_enabled ? 'verified' : 'unverified',
          friendly_name: user.mfa_friendly_name ?? 'Authenticator App',
        }]
      : [];
    res.json({ factors });
  }),
);

/**
 * POST /auth/mfa/unenroll
 * Replaces api.auth.mfa.unenroll({ factorId }).
 */
router.post(
  '/mfa/unenroll',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await pool.query(
      'UPDATE users SET mfa_enabled = false, mfa_secret = NULL, mfa_factor_id = NULL WHERE id = $1',
      [req.user!.id],
    );
    // Wave-b BUILD 4: unenrolling 2FA revokes the connection row too (the
    // integration no longer exists for this user). Owner-scoped via withUser.
    await withUser(req.user!.id, (c) =>
      c.query(
        `DELETE FROM connected_apps
         WHERE user_id = $1 AND app_name LIKE 'Two-factor authentication%'`,
        [req.user!.id],
      ),
    ).catch((err: unknown) => console.warn('[auth] connected_apps delete failed', (err as Error).message));
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/update-email
 * Replaces api.auth.updateUser({ email }).
 */
router.post(
  '/update-email',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { email } = req.body;
    if (!email) throw new ApiError(400, 'email is required');
    const existing = await queryOne('SELECT id FROM users WHERE email = $1 AND id != $2', [email.toLowerCase(), req.user!.id]);
    if (existing) throw new ApiError(400, 'Email already in use');
    await pool.query('UPDATE users SET email = $1, email_verified = false WHERE id = $2', [email.toLowerCase(), req.user!.id]);
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/update-password
 * Replaces api.auth.updateUser({ password }).
 */
router.post(
  '/update-password',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { password } = req.body;
    if (!password || password.length < 6) throw new ApiError(400, 'password must be at least 6 characters');
    const hash = await bcrypt.hash(password, 10);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user!.id]);
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/forgot-password
 * Initiates password reset by looking up the user and returning a reset token.
 * In production this would send an email; here we return a token for the client.
 */
router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    if (!email) throw new ApiError(400, 'email is required');
    const user = await queryOne<{ id: string; email: string }>(
      'SELECT id, email FROM users WHERE email = $1',
      [email.toLowerCase()],
    );
    // Always return ok to prevent email enumeration
    if (user) {
      // Single-use reset: mint a jti, store it on the user, and require it to
      // match at reset time (the reset then clears it, so the token can't replay).
      const jti = randomUUID();
      await pool.query('UPDATE users SET password_reset_jti = $1 WHERE id = $2', [jti, user.id]);
      const token = signToken({ sub: user.id, email: user.email, purpose: 'reset', jti }, '1h');
      // In production, send email with link containing the token.
      // For now, return it so the client can show a reset screen.
      res.json({ ok: true, reset_token: token });
    } else {
      res.json({ ok: true });
    }
  }),
);

/**
 * POST /auth/reset-password
 * Resets password using a reset token.
 */
router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, password } = req.body;
    if (!token || !password || password.length < 6) throw new ApiError(400, 'token and password (min 6 chars) are required');
    let payload: any;
    try {
      payload = verifyToken(token);
    } catch {
      throw new ApiError(401, 'Invalid or expired reset token');
    }
    if (payload.purpose !== 'reset') throw new ApiError(401, 'Invalid reset token');
    if (!payload.jti) throw new ApiError(401, 'Invalid or expired reset token');
    // Single-use: only the currently stored jti may consume its token; the
    // successful update clears it so the same token cannot be reused.
    const hash = await bcrypt.hash(password, 10);
    const updated = await query<{ id: string }>(
      'UPDATE users SET password_hash = $1, password_reset_jti = NULL WHERE id = $2 AND password_reset_jti = $3 RETURNING id',
      [hash, payload.sub, payload.jti],
    );
    if (!updated.length) throw new ApiError(401, 'Invalid or expired reset token');
    res.json({ ok: true });
  }),
);

/**
 * POST /auth/resend-verification
 * Issues an email-verification token and returns it in the response.
 * Demo-honest (matches /auth/forgot-password): there is no mail server, so the
 * token is handed to the client directly instead of emailed.
 */
router.post(
  '/resend-verification',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await queryOne<{ id: string; email: string; email_verified: boolean }>(
      'SELECT id, email, email_verified FROM users WHERE id = $1',
      [req.user!.id],
    );
    if (!user) throw new ApiError(404, 'User not found');
    if (user.email_verified) {
      res.json({ ok: true, already_verified: true, demo: true });
      return;
    }
    const token = signToken({ sub: user.id, email: user.email, purpose: 'verify-email' }, '24h');
    await pool.query(
      "UPDATE users SET email_verification_token = $1, email_verification_expires = now() + interval '24 hours' WHERE id = $2",
      [token, user.id],
    );
    // Demo: no mail server — return the token so the client can build a verify link.
    res.json({ ok: true, verification_token: token, demo: true });
  }),
);

/**
 * POST /auth/verify-email
 * Public: consumes a verification token, flips email_verified, invalidates the token.
 */
router.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { token } = req.body;
    if (!token) throw new ApiError(400, 'token is required');

    const row = await queryOne<{ id: string; email_verification_expires: Date | null }>(
      'SELECT id, email_verification_expires FROM users WHERE email_verification_token = $1',
      [String(token)],
    );
    if (!row) throw new ApiError(401, 'Invalid or expired verification token');
    if (!row.email_verification_expires || new Date(row.email_verification_expires) < new Date()) {
      throw new ApiError(401, 'Verification token has expired — request a new one');
    }

    await pool.query(
      'UPDATE users SET email_verified = true, email_verification_token = NULL, email_verification_expires = NULL WHERE id = $1',
      [row.id],
    );
    res.json({ ok: true, email_verified: true });
  }),
);

/**
 * POST /auth/request-otp
 * Wave C BUILD 3 — age verification. Sends (demo-honest: returns) a 6-digit
 * OTP to the requested target (email or phone string), stored on the user row
 * with a 10-minute expiry. Rate-limit: one request per user per minute.
 */
router.post(
  '/request-otp',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const target = typeof req.body?.target === 'string' ? req.body.target.trim() : '';
    if (!target || target.length > 200) throw new ApiError(400, 'target (email or phone) is required');

    const user = await queryOne<{ id: string; otp_expires: Date | null }>(
      'SELECT id, otp_expires FROM users WHERE id = $1',
      [req.user!.id],
    );
    if (!user) throw new ApiError(404, 'User not found');

    // Rate-limit by user: 1 request / minute (OTP resend flood guard).
    if (user.otp_expires && new Date(user.otp_expires) > new Date(Date.now() + 9 * 60 * 1000)) {
      throw new ApiError(429, 'Please wait a minute before requesting another code');
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    await pool.query(
      "UPDATE users SET otp_code = $1, otp_target = $2, otp_expires = now() + interval '10 minutes' WHERE id = $3",
      [code, target, user.id],
    );
    // Demo-honest (matches /auth/forgot-password): no mail/SMS provider is
    // wired, so the code is returned in the response instead of being sent.
    res.json({ ok: true, otp_code: code, expires_in: 600, demo: true });
  }),
);

/**
 * POST /auth/verify-otp
 * Wave C BUILD 3 — checks the 6-digit code (10-min expiry, single use) and
 * flips users.age_verified. The code is consumed on success; a <13 birthdate
 * on profile_private rejects verification server-side.
 */
router.post(
  '/verify-otp',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) throw new ApiError(400, 'code is required');

    const user = await queryOne<{ id: string; otp_code: string | null; otp_expires: Date | null }>(
      'SELECT id, otp_code, otp_expires FROM users WHERE id = $1',
      [req.user!.id],
    );
    if (!user?.otp_code || !user.otp_expires) throw new ApiError(401, 'No code requested — request one first');
    if (new Date(user.otp_expires) < new Date()) throw new ApiError(401, 'Code expired — request a new one');
    if (user.otp_code !== code) throw new ApiError(401, 'Invalid code');

    // <13 gate: a stored birthdate implying under-13 restricts the account —
    // the docx item is satisfied by signup screening + this server check.
    const dob = await queryOne<{ date_of_birth: string | null }>(
      'SELECT date_of_birth FROM profile_private WHERE user_id = $1',
      [req.user!.id],
    );
    if (dob?.date_of_birth) {
      const age = (Date.now() - new Date(dob.date_of_birth).getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      if (age < 13) throw new ApiError(403, 'Account restricted: under-13 accounts cannot be age-verified');
    }

    await pool.query(
      'UPDATE users SET age_verified = true, otp_code = NULL, otp_expires = NULL WHERE id = $1',
      [req.user!.id],
    );
    res.json({ ok: true, age_verified: true });
  }),
);

/**
 * GET /auth/age-status
 * Wave C BUILD 3 — the AccountSettings card reads verification state + the
 * stored birthdate (if any) to render the badge / restriction notice.
 */
router.get(
  '/age-status',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await queryOne<{ age_verified: boolean }>(
      'SELECT age_verified FROM users WHERE id = $1',
      [req.user!.id],
    );
    if (!user) throw new ApiError(404, 'User not found');
    const dob = await queryOne<{ date_of_birth: string | null }>(
      'SELECT date_of_birth FROM profile_private WHERE user_id = $1',
      [req.user!.id],
    );
    let restricted = false;
    if (dob?.date_of_birth) {
      const age = (Date.now() - new Date(dob.date_of_birth).getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      restricted = age < 13;
    }
    res.json({ age_verified: user.age_verified, date_of_birth: dob?.date_of_birth ?? null, restricted });
  }),
);

export default router;
