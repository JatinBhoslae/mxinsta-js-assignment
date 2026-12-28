import type { Request, Response, NextFunction } from 'express';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Postgres SQLSTATE codes that map to a specific client-facing status. */
const PG_STATUS: Record<string, number> = {
  '23505': 409, // unique_violation
  '23503': 400, // foreign_key_violation
  '23514': 400, // check_violation
  '22P02': 400, // invalid_text_representation
  '23502': 400, // not_null_violation — the client omitted a required column
  '42703': 400, // undefined_column — the client sent a column the table lacks
  'P0001': 400, // raise_exception — a domain error from a PL/pgSQL RPC
  '42501': 403, // insufficient_privilege — an RLS policy rejected the write
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message });
  }

  const e = err as { message?: string; code?: string; status?: number; statusCode?: number } | undefined;
  const message = e?.message || 'Internal server error';

  // Domain errors raised via `RAISE EXCEPTION` in PL/pgSQL RPCs (no custom ERRCODE).
  if (message.includes('Insufficient balance')) {
    return res.status(402).json({ error: message });
  }

  // Known SQLSTATE violations.
  const status = e?.code ? PG_STATUS[e.code] : undefined;
  if (status) {
    return res.status(status).json({ error: message });
  }

  // Node system errors (fs, http) already carry the correct HTTP status. Without
  // this they surface as 500s, e.g. a signed-URL request for a file that was
  // deleted returns 500 instead of 404.
  const carried = e?.statusCode ?? e?.status;
  if (typeof carried === 'number' && carried >= 400 && carried < 600) {
    return res.status(carried).json({ error: message });
  }

  console.error('[error]', err);
  res.status(500).json({ error: message });
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}
