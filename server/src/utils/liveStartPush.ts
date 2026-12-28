import { query } from '../db.js';
import { sendPushToUser } from './push.js';

/**
 * Live-start push fanout (companion to
 * db/migrations/20261221091000_live_start_notifications.sql).
 *
 * Pipeline map:
 *   1. DB trigger live_start_notify_followers_trg fires AFTER INSERT OR UPDATE
 *      OF status ON live_streams when a row becomes status='live'. It inserts
 *      one 'live' notifications row per follower (excluding the creator) whose
 *      user_preferences.notif_live is not FALSE (missing rows default TRUE,
 *      matching the column default). SECURITY DEFINER so the fanout can read
 *      user_preferences (RLS) without an app identity.
 *   2. This module fans WEB PUSH out to those same followers by reusing the
 *      established sendPushToUser() path (utils/push.ts — the same function
 *      routes/data.ts uses for messages/follows/mentions). It resolves the
 *      audience from notifications rows of type 'live' created in the last
 *      2 minutes, so it never double-notifies followers who opted out
 *      (no row -> no push).
 *
 * The server is the push driver for this event type (no mxinsta_changes
 * listener exists for notifications), so liveStartPushFanout() is invoked
 * from the generic CRUD INSERT hook in routes/data.ts right after the
 * existing sendPushToUser branches. Fire-and-forget: failures are logged and
 * swallowed — push must never break the primary live_streams write, matching
 * the discipline documented in utils/push.ts.
 */

const LIVE_PUSH_TITLE = "You're live";

/**
 * Push "creator is live" to followers who just received a 'live'
 * notification row (i.e. those with notif_live enabled).
 *
 * @param liveId    - the live_streams row id
 * @param creatorId - the stream creator (actor_id on the notification rows)
 */
export async function fanoutLiveStartPush(liveId: string, creatorId: string): Promise<void> {
  try {
    const creator = await query<{ display_name: string | null }>(
      'SELECT display_name FROM public.profiles WHERE user_id = $1',
      [creatorId],
    );
    const title = creator[0]?.display_name
      ? `${creator[0].display_name} is live`
      : LIVE_PUSH_TITLE;

    // Audience: followers who received a 'live' notification row for THIS
    // stream in the last 2 minutes. The trigger runs in the same transaction
    // as the INSERT that precedes this call, so the rows are visible; the
    // time window keeps re-delivery (e.g. a repeat UPDATE to 'live') bounded
    // and excludes stale rows from older streams.
    const audience = await query<{ user_id: string }>(
      `SELECT DISTINCT n.user_id
         FROM public.notifications n
        WHERE n.type = 'live'
          AND n.actor_id = $1
          AND n.created_at > now() - interval '2 minutes'
          AND n.user_id <> $1
        LIMIT 500`,
      [creatorId],
    );

    await Promise.allSettled(
      audience.map((row) =>
        sendPushToUser(row.user_id, { title, body: 'Tap to watch the stream' }),
      ),
    );
  } catch (err) {
    console.warn('[push] live-start fanout failed', err);
  }
}