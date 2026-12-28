import cron from 'node-cron';
import { query, pool } from '../db.js';

/**
 * BUILD 4d — scheduled-live reminders.
 *
 * Every minute, find live_rooms rows going live within the next 10 minutes
 * (status='scheduled', reminder_sent=false, scheduled_live_at set) and notify
 * the host's followers with a 'live_reminder' notification, then flip
 * reminder_sent=true so each room reminds exactly once.
 *
 * Plain pool, not withUser: notifications inserts here are system-generated
 * (actor_id = host) and the notifications table rows are per-recipient —
 * same shape as the admin broadcast inserts in routes/admin.ts.
 *
 * Host fire-and-forget failure must not abort follower fanout.
 */
export function startScheduledLiveCron() {
  cron.schedule('* * * * *', async () => {
    try {
      // Due rooms: scheduled to start within the next 10 minutes (or overdue
      // by <5 min so a slightly-late sweep still catches them).
      const due = await query<{ id: string; host_id: string; title: string | null; scheduled_live_at: string }>(
        `SELECT id, host_id, title, scheduled_live_at
         FROM live_rooms
         WHERE status = 'scheduled'
           AND reminder_sent = false
           AND scheduled_live_at IS NOT NULL
           AND scheduled_live_at <= now() + interval '10 minutes'
           AND scheduled_live_at >= now() - interval '5 minutes'
         LIMIT 25`,
      );
      if (due.length === 0) return;

      for (const room of due) {
        try {
          // Host notification (actor = host, like scheduled_published).
          await pool.query(
            `INSERT INTO notifications (user_id, actor_id, type) VALUES ($1, $1, 'live_reminder')`,
            [room.host_id],
          );
          // Follower fanout (exclude the host).
          await pool.query(
            `INSERT INTO notifications (user_id, actor_id, type)
             SELECT f.follower_id, $1, 'live_reminder'
             FROM follows f
             WHERE f.following_id = $1 AND f.follower_id <> $1`,
            [room.host_id],
          );
          await pool.query('UPDATE live_rooms SET reminder_sent = true WHERE id = $1', [room.id]);
        } catch (err: any) {
          console.error(`[cron] live reminder failed for room ${room.id}:`, err.message);
        }
      }
      console.log(`[cron] live reminders sent for ${due.length} room(s)`);
    } catch (err) {
      console.error('[cron] scheduled-live reminder error:', err);
    }
  });
  console.log('[cron] scheduled-live reminders started (every 1 min)');
}
