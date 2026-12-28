import cron from 'node-cron';

/**
 * Link history has a 30-day retention window (db/schema.sql `prune_link_history`).
 * GET /data/link-history prunes the caller's own rows, so a user who opens the
 * screen is always current; this job catches accounts that never open it.
 */
export function startLinkHistoryCron() {
  // 04:15 daily
  cron.schedule('15 4 * * *', async () => {
    const { pool } = await import('../db.js');
    try {
      const { rows } = await pool.query('SELECT public.prune_link_history() AS removed');
      console.log(`[cron] link history pruned: ${rows[0]?.removed ?? 0} rows`);
    } catch (err) {
      console.error('[cron] link history prune error:', err);
    }
  });
  console.log('[cron] link history retention started (daily 04:15)');
}
