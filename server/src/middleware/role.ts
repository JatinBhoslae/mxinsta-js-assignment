import type { Response, NextFunction } from 'express';
import { query } from '../db.js';
import type { AuthedRequest } from './auth.js';

/** Requires the authenticated user to have one of the given roles. */
export function requireRole(...roles: string[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    const rows = await query<{ role: string }>(
      'SELECT role FROM user_roles WHERE user_id = $1',
      [req.user.id],
    );
    const userRoles = new Set(rows.map((r) => r.role));
    if (!roles.some((r) => userRoles.has(r))) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    (req as any).userRoles = userRoles;
    next();
  };
}

export const requireAdmin = requireRole('admin');
export const requireAdminOrMod = requireRole('admin', 'moderator');
