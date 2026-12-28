import * as webpush from 'web-push';
import { query } from '../db.js';

let vapidReady = false;

function configureVapid(): void {
  if (vapidReady) return;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return;
  webpush.setVapidDetails('mailto:admin@mxinsta.mimeld.com', pub, priv);
  vapidReady = true;
}

export function vapidConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

export interface PushPayload {
  title: string;
  body: string;
}

/**
 * Fire-and-forget web push to every registered subscription of `userId`.
 * NEVER throws and NEVER rejects — push must not break the primary write
 * (messages/follows/mentions). Failures are logged and swallowed.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  try {
    configureVapid();
    if (!vapidReady) return;
    const subs = await query<{ endpoint: string; keys: { p256dh: string; auth: string } }>(
      'SELECT endpoint, keys FROM public.push_subscriptions WHERE user_id = $1',
      [userId],
    );
    if (!subs.length) return;
    await Promise.allSettled(
      subs.map((s) =>
        webpush
          .sendNotification(
            { endpoint: s.endpoint, keys: s.keys },
            JSON.stringify(payload),
          )
          .catch((err: { statusCode?: number }) => {
            // 404/410 = subscription expired/gone — drop the row so we stop
            // hammering a dead endpoint. Everything else: log and move on.
            if (err?.statusCode === 404 || err?.statusCode === 410) {
              query('DELETE FROM public.push_subscriptions WHERE endpoint = $1', [s.endpoint]).catch(() => {});
            } else {
              console.warn('[push] send failed', err?.statusCode ?? err);
            }
          }),
      ),
    );
  } catch (err) {
    console.warn('[push] sendPushToUser failed', err);
  }
}
