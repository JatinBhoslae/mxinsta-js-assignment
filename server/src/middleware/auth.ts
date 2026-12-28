import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt.js';
import { queryOne } from '../db.js';

export interface AuthedRequest extends Request {
  user?: { id: string; email: string };
}

/**
 * Sessions are stateless JWTs, but remote logout needs one point of state: the
 * login_log row minted at sign-in stores the token's jti, and revoking that
 * row (Login Activity → This wasn't me / Log out) denies every request carrying
 * the token. One indexed point lookup per authed request (ponytail-acceptable:
 * PK-style (jti, revoked_at) index, no cache). No jti (legacy/pre-migration
 * tokens and reset/verify purpose tokens) skips the check so old clients
 * survive until their natural expiry.
 */
export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const token = header.slice(7);
  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, email: payload.email };
    if (payload.jti) {
      // Denylist lookup must bypass login_log's RLS (the plain pool has no
      // app.current_user_id GUC, so RLS hid every row and revokes were
      // invisible). SECURITY DEFINER function exposes a single boolean.
      const revoked = await queryOne<{ is_session_revoked: boolean }>(
        'SELECT public.is_session_revoked($1) AS is_session_revoked',
        [payload.jti],
      );
      if (revoked?.is_session_revoked) return res.status(401).json({ error: 'Session revoked' });
    }
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Optional auth — attaches req.user if token present, but doesn't fail. */
export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const payload = verifyToken(header.slice(7));
      req.user = { id: payload.sub, email: payload.email };
    } catch {
      // ignore — leave req.user undefined
    }
  }
  next();
}
