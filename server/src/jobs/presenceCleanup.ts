import cron from 'node-cron';
import { query } from '../db.js';

/**
 * Presence cleanup — two kinds of stale rows that leak when sockets die or
 * rooms end without explicit leave:
 *
 * 1. live_streams left with status='live' and no socket behind them. The
 *    client flips status via generic CRUD; a crashed host/closed tab leaves
 *    the row 'live' forever (prod 2026-12-21 had a stream stuck 'live' since
 *    2026-12-17). Admin insights count these as liveNow, and the admin panel
 *    shows a dead stream under "Live right now".
 *    Heuristic: no heartbeat for > 15 min — live_streams.started_at is only
 *    updated when the row changes, and any viewer-count/heartbeat update
 *    touches it; a stream genuinely running longer than 15 min without a
 *    single row update is treated as dead. (viewers_peak bumps on
 *    connection, so actively-watched streams keep moving.)
 *
 * 2. live_room_participants rows with left_at set (already-left) older than
 *    7 days, and live_room_guests 'removed' rows older than 7 days — they
 *    keep unique (room_id, user_id) slots occupied and bloat guest queries.
 *
 * Plain pool on purpose: this is a global housekeeping sweep, not a
 * user-scoped read (same posture as jobs/linkHistory.ts).
 */
const STALE_STREAM_MINUTES = 15;
const PARTICIPANT_RETENTION_DAYS = 7;

export function startPresenceCleanupCron() {
  // Every 10 minutes — presence staleness is not second-critical.
  cron.schedule('*/10 * * * *', async () => {
    try {
      const streams = await query<{ id: string; title: string | null }>(
        `UPDATE live_streams
            SET status = 'ended', ended_at = now()
          WHERE status = 'live'
            AND started_at < now() - ($1 || ' minutes')::interval
          RETURNING id, title`,
        [String(STALE_STREAM_MINUTES)],
      );
      if (streams.length) {
        console.log(
          `[cron] presence cleanup: ended ${streams.length} stale stream(s): ${streams.map((s) => s.id).join(', ')}`,
        );
      }

      const parts = await query<{ id: string }>(
        `DELETE FROM live_room_participants
          WHERE left_at IS NOT NULL
            AND left_at < now() - ($1 || ' days')::interval
          RETURNING id`,
        [String(PARTICIPANT_RETENTION_DAYS)],
      );
      const guests = await query<{ id: string }>(
        `DELETE FROM live_room_guests
          WHERE state = 'removed'
            AND created_at < now() - ($1 || ' days')::interval
          RETURNING id`,
        [String(PARTICIPANT_RETENTION_DAYS)],
      );
      if (parts.length || guests.length) {
        console.log(
          `[cron] presence cleanup: pruned ${parts.length} left participant(s), ${guests.length} removed guest(s)`,
        );
      }
    } catch (err) {
      console.error('[cron] presence cleanup error:', err);
    }
  });
  console.log('[cron] presence cleanup started (every 10 min)');
}