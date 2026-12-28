import { Router } from 'express';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError } from '../middleware/error.js';
import { pool, query } from '../db.js';
import {
  EVENT_TYPES,
  MAX_BATCH_SIZE,
  buildEventInsert,
  normalizeEventBatch,
  type IncomingEvent,
} from '../utils/events.js';

/**
 * Behavioral events pipeline (Dec 2026):
 *  - POST /events            ingest a batch of behavioral events
 *  - GET  /events/analytics/retention   day-N retention cohorts
 *  - GET  /events/analytics/funnel      ordered event-type funnel
 *
 * Mounted at /events in server/src/index.ts.
 */

const router = Router();

// ---------------------------------------------------------------------------
// Ingestion — batch friendly. Accepts either a single event object or an
// array of them (client batches flush here). Fire-and-forget from the web
// client, so we validate loosely but never trust: event_type is checked
// against an allowlist plus a generic pattern, props are size-capped.
// ---------------------------------------------------------------------------
router.post('/', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const raw = req.body;
  const list: IncomingEvent[] = Array.isArray(raw) ? raw : [raw];
  if (!Array.isArray(list) || list.length === 0) throw new ApiError(400, 'Events array required');
  if (list.length > MAX_BATCH_SIZE) throw new ApiError(400, `Batch too large (max ${MAX_BATCH_SIZE})`);

  const events = normalizeEventBatch(list);
  if (events.length === 0) throw new ApiError(400, 'No valid events in batch');

  // Inserts run under the caller's RLS identity (insert-own policy).
  const { sql, params } = buildEventInsert(events, req.user!.id);
  await pool.query(sql, params);

  res.status(202).json({ ok: true, accepted: events.length });
}));

// ---------------------------------------------------------------------------
// Retention cohorts
// ---------------------------------------------------------------------------
router.get('/analytics/retention', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const cohortEvent = (req.query.cohort_event as string) || null;
  const eventType = (req.query.event_type as string) || 'app_open';
  const maxDay = Math.min(Math.max(parseInt(String(req.query.max_day ?? '30'), 10) || 30, 0), 365);
  const startDate = (req.query.start_date as string) || null;
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new ApiError(400, 'start_date must be YYYY-MM-DD');

  const rows = await query(
    `SELECT * FROM public.user_event_retention($1, $2, $3, $4::date)`,
    [cohortEvent, eventType, maxDay, startDate],
  );
  res.json({ cohort_event: cohortEvent, event_type: eventType, max_day: maxDay, rows });
}));

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------
router.post('/analytics/funnel', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const { steps, since, limit } = req.body ?? {};
  if (!Array.isArray(steps) || steps.length < 2) throw new ApiError(400, 'steps must be an array of >= 2 event types');
  if (steps.length > 12) throw new ApiError(400, 'steps too long (max 12)');
  for (const s of steps) {
    if (typeof s !== 'string' || (!EVENT_TYPES.has(s) && !/^[a-z][a-z0-9_]{0,63}$/.test(s))) {
      throw new ApiError(400, `Invalid step event type: ${s}`);
    }
  }
  const rows = await query(
    `SELECT * FROM public.user_event_funnel($1::text[], $2::timestamptz, $3::int)`,
    [steps, since ?? null, Math.min(Math.max(parseInt(String(limit ?? '5000'), 10) || 5000, 1), 50000)],
  );
  res.json({ steps, rows });
}));

/** Convenience: GET funnel with comma-separated steps (for quick curl checks). */
router.get('/analytics/funnel', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const stepsArg = String(req.query.steps ?? '');
  const steps = stepsArg.split(',').map((s) => s.trim()).filter(Boolean);
  if (steps.length < 2) throw new ApiError(400, 'steps query param must list >= 2 comma-separated event types');
  const rows = await query(
    `SELECT * FROM public.user_event_funnel($1::text[], $2::timestamptz, $3::int)`,
    [steps, (req.query.since as string) ?? null, Math.min(Math.max(parseInt(String(req.query.limit ?? '5000'), 10) || 5000, 1), 50000)],
  );
  res.json({ steps, rows });
}));

export default router;