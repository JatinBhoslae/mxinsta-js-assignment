import cron from 'node-cron';
import { config } from '../config.js';

/**
 * Cron job that calls the /admin/publish-scheduled endpoint every minute
 * to publish due scheduled posts. Replaces the MXInsta pg_cron job.
 */
export function startScheduledPostsCron() {
  // Every minute
  cron.schedule('* * * * *', async () => {
    try {
      const url = `http://127.0.0.1:${config.port}/admin/publish-scheduled`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'x-publish-secret': config.secrets.publish,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      if (!res.ok) {
        console.error('[cron] publish-scheduled failed:', res.status, await res.text());
      }
    } catch (err) {
      console.error('[cron] publish-scheduled error:', err);
    }
  });
  console.log('[cron] scheduled posts publisher started (every 1 min)');
}
