import { query, queryOne } from '../db.js';

/**
 * Self-healing demo-data top-up.
 *
 * Seeded stories decay on a fixed 24h expiry window, so the story feed drains
 * daily. This module tops the pool back up on a schedule — insert-only:
 * it never deletes or updates existing content (the demo_guard_no_delete
 * triggers would block deletes anyway), never creates users, and is
 * idempotent (it checks counts against targets, not timestamps).
 *
 * Runs only when demo mode is ON (app_settings.demo_mode — the same flag the
 * demo_guard_no_delete triggers read via is_demo_mode()).
 */

const STORY_TARGET = 90; // desired live stories (expires_at > now())
const STORY_MAX_PER_RUN = 30; // batch cap — never exceed target in one run
const STALE_CONVERSATION_DAYS = 3; // older than this → get a fresh message
const MAX_MESSAGES_PER_CONVERSATION = 2;
const HASHTAG_TARGET = 40;
const POST_LINKS_PER_NEW_HASHTAG = 6; // keep new hashtag pages non-empty

const TOPUP_INTERVAL_MS = 30 * 60 * 1000;
const BOOT_DELAY_MS = 10_000; // let the app come up first

// Verified-200 URLs reused from live DB content (captured 2026-12-11).
// Used only as fallback when the runtime pools read from the DB are empty.
const FALLBACK_STORY_IMAGES = [
  'https://images.unsplash.com/photo-1682687220742-aba13b6e50ba?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1682686581484-a220483e6291?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1682695794947-17061dc284dd?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1682695796954-bad0d0f59ff1?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1080&h=1920&fit=crop',
  'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=1080&h=1920&fit=crop',
];
const FALLBACK_STORY_VIDEOS = [
  'https://videos.pexels.com/video-files/3045163/3045163-hd_1920_1080_25fps.mp4',
  'https://videos.pexels.com/video-files/3214448/3214448-uhd_2560_1440_25fps.mp4',
  'https://videos.pexels.com/video-files/2519660/2519660-hd_1920_1080_24fps.mp4',
  'https://videos.pexels.com/video-files/2516160/2516160-hd_1920_1080_24fps.mp4',
  'https://videos.pexels.com/video-files/3209828/3209828-uhd_2560_1440_25fps.mp4',
];

// Short varied story overlays, loosely matched to the media vibe.
const STORY_OVERLAYS = [
  'golden hour 🌅',
  'new drop soon 👀',
  'behind the scenes',
  'weekend vibes',
  'back at it',
  'little things ✨',
  'on repeat today',
  'you need to see this',
  'day well spent',
  'almost there',
  'slow mornings',
  'charging up ⚡',
];

// Plausible, low-key DM lines — demo realism, not spam.
const DM_LINES = [
  'hey! did you see the new update?',
  'that post you shared was great',
  'are you free this weekend?',
  'just sent you something 👀',
  'the reels today are on point',
  'lets collab on something soon',
  'loved your last story',
  'did you catch the live earlier?',
  'sending you the details tonight',
  'this app keeps getting better 😄',
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Same source of truth as the demo_guard_no_delete triggers (is_demo_mode()). */
async function isDemoMode(): Promise<boolean> {
  const row = await queryOne<{ demo: boolean }>(
    `SELECT COALESCE((SELECT demo_mode FROM app_settings WHERE id), false) AS demo`,
  );
  return row?.demo === true;
}

/** All existing non-suspended users, oldest first — stable rotation order. */
async function listUserIds(): Promise<string[]> {
  const rows = await query<{ id: string }>(
    `SELECT u.id FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE NOT COALESCE(p.is_suspended, false)
     ORDER BY u.created_at, u.id`,
  );
  return rows.map((r) => r.id);
}

/** Media pools reused from content already in the DB (verified URLs). */
async function loadMediaPools(): Promise<{ images: string[]; videos: string[] }> {
  const images = await query<{ media_url: string }>(
    `SELECT DISTINCT media_url FROM stories
     WHERE media_type = 'image' AND media_url LIKE 'https://%'

     UNION

     SELECT DISTINCT image_url FROM post_images
     WHERE image_url LIKE 'https://%'
     LIMIT 40`,
  );
  const videos = await query<{ url: string }>(
    `SELECT DISTINCT video_url AS url FROM reels WHERE video_url LIKE 'https://%'

     UNION

     SELECT DISTINCT media_url AS url FROM stories
     WHERE media_type = 'video' AND media_url LIKE 'https://%'`,
  );
  return {
    images: images.length > 0 ? images.map((r) => r.media_url) : FALLBACK_STORY_IMAGES,
    videos: videos.length > 0 ? videos.map((r) => r.url) : FALLBACK_STORY_VIDEOS,
  };
}

/**
 * Bring live stories (expires_at > now()) up to STORY_TARGET, rotating
 * through existing users so the same accounts aren't hit every run.
 */
async function topUpStories(cursorState: { cursor: number }): Promise<number> {
  const [{ live }, userIds, pools] = await Promise.all([
    queryOne<{ live: string }>(
      `SELECT count(*)::text AS live FROM stories WHERE expires_at > now()`,
    ).then((r) => r ?? { live: '0' }),
    listUserIds(),
    loadMediaPools(),
  ]);
  const liveCount = parseInt(live, 10);
  const deficit = STORY_TARGET - liveCount;
  if (deficit <= 0 || userIds.length === 0) return 0;

  const batch = Math.min(deficit, STORY_MAX_PER_RUN);
  const rows: Array<{
    userId: string;
    mediaUrl: string;
    mediaType: 'image' | 'video';
    duration: number;
    createdAt: Date;
    expiresAt: Date;
    overlay: string | null;
  }> = [];

  for (let i = 0; i < batch; i++) {
    const userId = userIds[(cursorState.cursor + i) % userIds.length];
    // ~80% image, ~20% video — mirrors the existing pool distribution.
    const useVideo = pools.videos.length > 0 && Math.random() < 0.2;
    const mediaUrl = useVideo ? pick(pools.videos) : pick(pools.images);
    // Backdate creation 0–30 min for realism; expiry lands 1–24h after
    // creation so the pool decays smoothly instead of in one daily wave.
    const createdAt = new Date(Date.now() - randInt(0, 30) * 60_000);
    const expiresAt = new Date(createdAt.getTime() + randInt(60, 60 * 24) * 60_000);
    rows.push({
      userId,
      mediaUrl,
      mediaType: useVideo ? 'video' : 'image',
      duration: useVideo ? 15 : 5,
      createdAt,
      expiresAt,
      overlay: Math.random() < 0.5 ? pick(STORY_OVERLAYS) : null,
    });
  }

  await query(
    `INSERT INTO stories (user_id, media_url, media_type, duration, expires_at, created_at, text_overlay)
     SELECT user_id, media_url, media_type, duration, expires_at, created_at, text_overlay
     FROM unnest(
       $1::uuid[], $2::text[], $3::text[], $4::int[], $5::timestamptz[], $6::timestamptz[], $7::text[]
     ) AS t(user_id, media_url, media_type, duration, expires_at, created_at, text_overlay)`,
    [
      rows.map((r) => r.userId),
      rows.map((r) => r.mediaUrl),
      rows.map((r) => r.mediaType),
      rows.map((r) => r.duration),
      rows.map((r) => r.expiresAt),
      rows.map((r) => r.createdAt),
      rows.map((r) => r.overlay),
    ],
  );

  cursorState.cursor = (cursorState.cursor + batch) % userIds.length;
  return batch;
}

/**
 * If a conversation's newest message is older than STALE_CONVERSATION_DAYS,
 * insert 1–2 plausible messages from its actual participants (alternating
 * sender, timestamps recent). Fresh conversations are left untouched, so
 * repeated runs don't pile up messages.
 */
async function topUpMessages(): Promise<number> {
  const stale = await query<{ id: string; senders: string[] | null }>(
    `SELECT c.id,
            COALESCE(
              (SELECT array_agg(s.sender_id ORDER BY s.cnt DESC)
               FROM (
                 SELECT m.sender_id, count(*) AS cnt
                 FROM messages m
                 WHERE m.conversation_id = c.id
                 GROUP BY m.sender_id
               ) s),
              (SELECT array_agg(cp.user_id ORDER BY cp.joined_at)
               FROM conversation_participants cp
               WHERE cp.conversation_id = c.id)
            ) AS senders
     FROM conversations c
     LEFT JOIN messages m ON m.conversation_id = c.id
     GROUP BY c.id
     HAVING COALESCE(max(m.created_at), c.created_at) < now() - ($1 || ' days')::interval`,
    [String(STALE_CONVERSATION_DAYS)],
  );

  let inserted = 0;
  for (const conv of stale) {
    const senders = conv.senders ?? [];
    if (senders.length < 2) continue;
    const count = randInt(1, MAX_MESSAGES_PER_CONVERSATION);
    // First message lands within the last ~2 hours; a second one replies
    // a few minutes later. Timestamps ascend so ordering looks natural.
    let at = Date.now() - randInt(30, 110) * 60_000;
    const rows: Array<{ senderId: string; text: string; createdAt: Date }> = [];
    for (let i = 0; i < count; i++) {
      rows.push({
        senderId: senders[i % senders.length],
        text: pick(DM_LINES),
        createdAt: new Date(at),
      });
      at += randInt(1, 4) * 60_000;
    }
    await query(
      `INSERT INTO messages (conversation_id, sender_id, text, created_at)
       SELECT conversation_id, sender_id, text, created_at
       FROM unnest($1::uuid[], $2::uuid[], $3::text[], $4::timestamptz[])
       AS t(conversation_id, sender_id, text, created_at)`,
      [rows.map(() => conv.id), rows.map((r) => r.senderId), rows.map((r) => r.text), rows.map((r) => r.createdAt)],
    );
    inserted += rows.length;
  }
  return inserted;
}

/**
 * Keep hashtags above HASHTAG_TARGET. New tags get a handful of links to
 * existing posts (insert-only, unique-constrained) so hashtag pages aren't
 * empty, and posts_count reflects the actual linked posts.
 */
async function topUpHashtags(): Promise<number> {
  const [{ total }, existing] = await Promise.all([
    queryOne<{ total: string }>(`SELECT count(*)::text AS total FROM hashtags`).then((r) => r ?? { total: '0' }),
    query<{ name: string }>(`SELECT name FROM hashtags`),
  ]);
  const deficit = HASHTAG_TARGET - parseInt(total, 10);
  if (deficit <= 0) return 0;

  const existingNames = new Set(existing.map((r) => r.name));
  const CANDIDATES = [
    'sunrise', 'workout', 'foodie', 'reels', 'aesthetic', 'motivation',
    'lifestyle', 'home', 'gardening', 'baking', 'running', 'cricket',
    'chess', 'pottery', 'calligraphy', 'thrifting', 'vanlife', 'minimalism',
    'journaling', 'stargazing', 'surfing', 'climbing', 'knitting', 'mixology',
  ];
  const toAdd = CANDIDATES.filter((n) => !existingNames.has(n)).slice(0, deficit);
  if (toAdd.length === 0) return 0;

  // Sample existing post ids to link so new hashtag pages render content.
  const posts = await query<{ id: string }>(
    `SELECT id FROM posts WHERE status = 'published' ORDER BY random() LIMIT $1`,
    [toAdd.length * POST_LINKS_PER_NEW_HASHTAG],
  );

  const insertedTags = await query<{ id: string; name: string }>(
    `INSERT INTO hashtags (name, posts_count)
     SELECT name, 0 FROM unnest($1::text[]) AS t(name)
     ON CONFLICT (name) DO NOTHING
     RETURNING id, name`,
    [toAdd],
  );
  if (insertedTags.length === 0) return 0;

  // Link real posts + set posts_count to the true linked count.
  let linked = 0;
  const tagIds = insertedTags.map((t) => t.id);
  const tagCounts: number[] = [];
  let postIdx = 0;
  for (const tag of insertedTags) {
    const slice = posts.slice(postIdx, postIdx + POST_LINKS_PER_NEW_HASHTAG);
    postIdx += POST_LINKS_PER_NEW_HASHTAG;
    tagCounts.push(slice.length);
    if (slice.length === 0) continue;
    await query(
      `INSERT INTO post_hashtags (post_id, hashtag_id)
       SELECT post_id, hashtag_id FROM unnest($1::uuid[], $2::uuid[]) AS t(post_id, hashtag_id)
       ON CONFLICT (post_id, hashtag_id) DO NOTHING`,
      [slice.map((p) => p.id), slice.map(() => tag.id)],
    );
    linked += slice.length;
  }
  // posts_count = actual linked posts for the tags we just created (insert-owned rows only).
  await query(
    `UPDATE hashtags SET posts_count = data.cnt
     FROM unnest($1::uuid[], $2::int[]) AS data(id, cnt)
     WHERE hashtags.id = data.id`,
    [tagIds, tagCounts],
  );
  return insertedTags.length;
}

let loggedDisabled = false;

/** Run one top-up pass. Returns nothing; logs a one-line summary. */
export async function runDemoTopup(): Promise<void> {
  try {
    if (!(await isDemoMode())) {
      if (!loggedDisabled) {
        console.log('[topup] demo mode is off — skipping (will re-check each cycle)');
        loggedDisabled = true;
      }
      return;
    }
    loggedDisabled = false;

    const cursorState = { cursor: 0 };
    const stories = await topUpStories(cursorState);
    const messages = await topUpMessages();
    const hashtags = await topUpHashtags();
    const live = await queryOne<{ live: string }>(
      `SELECT count(*)::text AS live FROM stories WHERE expires_at > now()`,
    );
    console.log(
      `topup: +${stories} stories, +${messages} messages, +${hashtags} hashtags (live stories: ${live?.live ?? '?'})`,
    );
  } catch (err) {
    console.error('[topup] run failed:', err);
  }
}

/** Wire into server lifecycle: once ~10s after boot, then every 30 min. */
export function startDemoTopup(): void {
  const boot = setTimeout(() => {
    void runDemoTopup();
  }, BOOT_DELAY_MS);
  boot.unref();

  const interval = setInterval(() => {
    void runDemoTopup();
  }, TOPUP_INTERVAL_MS);
  interval.unref();

  console.log('[topup] demo top-up scheduled (boot +10s, then every 30 min)');
}
