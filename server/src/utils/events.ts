/**
 * Behavioral events ingestion helpers (shared by routes/analytics.ts).
 *
 * Events are append-only rows in public.user_events. We validate/normalize
 * here so the route stays thin and the DB only ever sees well-formed rows.
 *
 * RLS: user_events has an insert-own policy keyed on app_current_user_id(),
 * so ingestion must run inside withUser() (which sets the GUC for the
 * transaction's connection). buildEventValues() produces the parameterized
 * VALUES rows; the route binds the caller's user_id as the first parameter.
 */

/** Canonical event vocabulary. Unknown-but-well-formed types are still
 *  accepted (clients can ship new events without a server deploy) as long
 *  as they match the generic pattern below. */
export const EVENT_TYPES = new Set([
  'app_open',
  'screen_view',
  'post_view',
  'like',
  'comment',
  'follow',
  'search',
  'share',
  'live_watch',
  'checkout_start',
  'checkout_complete',
]);

export const MAX_BATCH_SIZE = 200;
const MAX_PROPS_BYTES = 4096;
const EVENT_TYPE_RE = /^[a-z][a-z0-9_]{0,63}$/;

export interface IncomingEvent {
  event_type?: unknown;
  entity_type?: unknown;
  entity_id?: unknown;
  props?: unknown;
  created_at?: unknown;
}

export interface NormalizedEvent {
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  props: Record<string, unknown>;
  created_at: Date;
}

function clampText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t.slice(0, max) : null;
}

/** Validate one incoming event. Returns null when unusable. */
export function normalizeEvent(e: IncomingEvent): NormalizedEvent | null {
  if (!e || typeof e !== 'object') return null;
  const eventType = clampText(e.event_type, 64);
  if (!eventType || !EVENT_TYPE_RE.test(eventType)) return null;

  let props: Record<string, unknown> = {};
  if (e.props && typeof e.props === 'object' && !Array.isArray(e.props)) {
    props = e.props as Record<string, unknown>;
    // Size cap: replace oversized props with a marker (keep the event).
    try {
      if (JSON.stringify(props).length > MAX_PROPS_BYTES) props = { _truncated: true };
    } catch {
      props = {};
    }
  }

  let createdAt = new Date();
  if (e.created_at != null) {
    const d = new Date(e.created_at as string | number);
    if (!Number.isNaN(d.getTime())) createdAt = d;
  }

  return {
    event_type: eventType,
    entity_type: clampText(e.entity_type, 64),
    entity_id: clampText(e.entity_id, 128),
    props,
    created_at: createdAt,
  };
}

/** Normalize a whole batch, dropping invalid entries. */
export function normalizeEventBatch(list: IncomingEvent[]): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (const e of list) {
    const n = normalizeEvent(e);
    if (n) out.push(n);
  }
  return out;
}

/**
 * Build a multi-row INSERT statement for a normalized batch.
 *
 * Placeholder layout: $1 = user_id (bound by the caller from the authed
 * request — never from the body), then 5 params per event row
 * (event_type, entity_type, entity_id, props::jsonb, created_at).
 *
 * Returns { sql, params } where params[0] must be the user_id.
 */
export function buildEventInsert(events: NormalizedEvent[], userId: string): { sql: string; params: unknown[] } {
  const params: unknown[] = [userId];
  const rows: string[] = [];
  events.forEach((e) => {
    const o = params.length + 1;
    rows.push(`($1, $${o}, $${o + 1}, $${o + 2}, $${o + 3}::jsonb, $${o + 4})`);
    params.push(e.event_type, e.entity_type, e.entity_id, JSON.stringify(e.props), e.created_at);
  });
  const sql =
    `INSERT INTO public.user_events (user_id, event_type, entity_type, entity_id, props, created_at) ` +
    'VALUES ' + rows.join(', ');
  return { sql, params };
}