import { useEffect, useRef, useCallback } from 'react';

/**
 * useEventTracking — lightweight behavioral event tracker (Dec 2026).
 *
 * Fire-and-forget client: events are queued in memory, flushed as a batch
 * (max 20 events / every 5s / pagehide) to POST /events on the MXInsta
 * API. Nothing here ever blocks or throws into the app — a failed flush is
 * dropped silently (next flush picks up whatever is left, capped).
 *
 * Canonical event types (server also accepts any snake_case type):
 *   app_open, screen_view, post_view, like, comment, follow, search,
 *   share, live_watch, checkout_start, checkout_complete
 *
 * Integration (single clearly-marked point — see report):
 *   Mount `useEventTracking()` ONCE at the app root (e.g. inside the
 *   authenticated layout in Index.tsx / App shell). It then:
 *     - fires `app_open` once per session on mount (when authed), and
 *     - auto-tracks `screen_view` on react-router location changes.
 *   Everywhere else, call the returned `track()` (or the module-level
 *   `trackEvent()` from any non-React code):
 *
 *     const { track } = useEventTracking();
 *     track('post_view', 'post', postId);
 *     track('checkout_start', 'cart', undefined, { total: 42.5 });
 *
 * Auth: uses the same 'mxinsta_token' localStorage key as the rest of the
 * app (see useFeatures.ts / integrations/api/client.ts). When there is
 * no token (logged out) events are dropped — the server requires auth.
 */

const API = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'mxinsta_token';
const FLUSH_INTERVAL_MS = 5000;
const MAX_BATCH = 20;
const MAX_QUEUE = 200;

export interface EventPayload {
  event_type: string;
  entity_type?: string | null;
  entity_id?: string | null;
  props?: Record<string, unknown>;
  created_at?: string;
}

// ---------------------------------------------------------------------------
// Module-level singleton queue — shared by the hook instances and by the
// plain `trackEvent()` escape hatch so events batch together regardless of
// where they originate.
// ---------------------------------------------------------------------------
let queue: EventPayload[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;
let appOpenFired = false;

function getToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

async function flush(): Promise<void> {
  if (queue.length === 0) return;
  const token = getToken();
  if (!token) {
    queue = [];
    return;
  }
  const batch = queue.splice(0, MAX_BATCH);
  try {
    // keepalive: survives pagehide/unload so the last batch still lands.
    await fetch(`${API}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(batch),
      keepalive: true,
    });
  } catch {
    // fire-and-forget: drop the batch, never surface errors to the app.
  }
}

function ensureFlushLoop(): void {
  if (flushTimer || typeof window === 'undefined') return;
  flushTimer = setInterval(() => void flush(), FLUSH_INTERVAL_MS);
  window.addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
}

/** Module-level tracker usable outside React (plain .ts modules). */
export function trackEvent(
  eventType: string,
  entityType?: string | null,
  entityId?: string | null,
  props?: Record<string, unknown>,
): void {
  if (!eventType || typeof window === 'undefined') return;
  if (!getToken()) return; // logged out — nothing to attribute to
  queue.push({
    event_type: eventType,
    entity_type: entityType ?? null,
    entity_id: entityId ?? null,
    props: props ?? {},
    created_at: new Date().toISOString(),
  });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  ensureFlushLoop();
  if (queue.length >= MAX_BATCH) void flush();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface EventTracker {
  /** Fire-and-forget event tracker. */
  track: typeof trackEvent;
  /** Force-flush pending events (e.g. before navigating to checkout). */
  flush: () => void;
}

/**
 * Mount once at an authenticated app root to get auto `app_open` +
 * `screen_view` tracking. Safe to mount multiple times (app_open is
 * session-deduped; extra instances are harmless).
 */
export function useEventTracking(autoTrackScreens = true): EventTracker {
  const track = useCallback<typeof trackEvent>((...args) => trackEvent(...args), []);

  useEffect(() => {
    if (!getToken()) return;
    ensureFlushLoop();
    if (!appOpenFired) {
      appOpenFired = true;
      trackEvent('app_open', 'app', null, { ts: Date.now() });
    }
  }, [track]);

  // Auto screen_view on react-router location changes (only when the hook
  // is mounted inside a Router context; guarded so a bare mount is safe).
  useLocationSafe(autoTrackScreens, track);

  return { track, flush: () => void flush() };
}

/**
 * Minimal location watcher that does NOT import react-router (avoids a
 * hard dependency + keeps this file mountable anywhere). It listens for
 * popstate/pushState via a patched history and the `popstate` event; for
 * SPA navigations done through <Link>, react-router dispatches popstate-
 * compatible events in most versions — worst case some screen_views are
 * missed, which is acceptable for analytics.
 */
function useLocationSafe(enabled: boolean, track: typeof trackEvent): void {
  const lastPath = useRef<string>('');
  useEffect(() => {
    if (!enabled || !getToken()) return;
    const report = () => {
      const path = window.location.pathname + window.location.search;
      if (path === lastPath.current) return;
      lastPath.current = path;
      track('screen_view', 'screen', path);
    };
    // Initial view
    report();
    window.addEventListener('popstate', report);
    // Patch pushState/replaceState once (idempotent guard on window).
    const w = window as any;
    if (!w.__mxEventTrackingPatched) {
      w.__mxEventTrackingPatched = true;
      const origPush = history.pushState.bind(history);
      const origReplace = history.replaceState.bind(history);
      history.pushState = (...args: any[]) => {
        origPush(...args);
        window.dispatchEvent(new PopStateEvent('popstate'));
      };
      history.replaceState = (...args: any[]) => {
        origReplace(...args);
        window.dispatchEvent(new PopStateEvent('popstate'));
      };
    }
    return () => window.removeEventListener('popstate', report);
  }, [enabled, track]);
}

export default useEventTracking;