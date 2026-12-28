import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';

export type AdminUser = {
  id: string; // auth users.id — the same value profiles.user_id references
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean | null;
  is_suspended: boolean | null;
  email: string | null;
  created_at: string;
  roles: string[];
  // Not returned by POST /admin/users (routes/admin.ts action 'list' selects a
  // fixed column set); fetched separately in useAdminUsers and optional so the
  // panel degrades gracefully while the follow-up query is in flight.
  is_private?: boolean | null;
  posts_count?: number | null;
  followers_count?: number | null;
};

/**
 * Normalize one row from POST /admin/users (routes/admin.ts dataset 'users').
 * The server joins users+profiles but only returns a subset of profile
 * columns, and pg returns count/text aggregates as strings:
 *  - `roles` arrives as a pg array — sometimes the literal string '{}' when
 *    empty (pg returns text[] that way through some drivers), so coerce.
 *  - the row's `id` IS the profiles.user_id (users.id === profiles.user_id);
 *    alias it to `user_id` so mutation call sites keep working.
 */
function normalizeAdminUser(u: Record<string, unknown>): AdminUser {
  const roles = u.roles;
  return {
    id: u.id as string,
    user_id: (u.user_id as string) ?? (u.id as string),
    username: u.username as string,
    display_name: u.display_name as string,
    avatar_url: (u.avatar_url as string | null) ?? null,
    is_verified: (u.is_verified as boolean | null) ?? null,
    is_suspended: (u.is_suspended as boolean | null) ?? null,
    email: (u.email as string | null) ?? null,
    created_at: u.created_at as string,
    roles: Array.isArray(roles) ? (roles as string[]) : typeof roles === 'string' && roles ? roles.split(',').filter(Boolean) : [],
  };
}

export const useAdminStats = (enabled = true) =>
  useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const { data, error } = await api.functions.invoke('admin-stats', { method: 'POST' });
      if (error) throw error;
      // pg returns count() as text — coerce the trend series to numbers so
      // recharts renders real values instead of string coordinates.
      const trend = ((data?.trend ?? []) as Array<Record<string, unknown>>).map((t) => ({
        date: t.date as string,
        signups: Number(t.signups ?? 0),
        posts: Number(t.posts ?? 0),
        reports: Number(t.reports ?? 0),
      }));
      return { counts: (data?.counts ?? {}) as Record<string, number>, trend };
    },
    enabled,
    staleTime: 60_000,
  });

export const useAdminUsers = (search: string, offset: number, enabled = true) =>
  useQuery({
    queryKey: ['admin-users', search, offset],
    queryFn: async () => {
      const { data, error } = await api.functions.invoke('admin-users', {
        method: 'POST',
        body: { action: 'list', search, offset, limit: 50 },
      });
      if (error) throw error;
      const users = ((data?.users ?? []) as Array<Record<string, unknown>>).map(normalizeAdminUser);
      // The admin-users list omits is_private/posts_count/followers_count
      // (routes/admin.ts action 'list' column set), but UsersPanel displays
      // them. Enrich via the generic profiles read; ignore failures so the
      // list still renders without the extras.
      try {
        const ids = users.map((u) => u.user_id).filter(Boolean);
        if (ids.length) {
          const { data: profs } = await api
            .from('profiles')
            .select('user_id, is_private, posts_count, followers_count')
            .in('user_id', ids);
          const byId = new Map(
            ((profs ?? []) as Array<{ user_id: string; is_private: boolean | null; posts_count: number | null; followers_count: number | null }>)
              .map((p) => [p.user_id, p]),
          );
          for (const u of users) {
            const p = byId.get(u.user_id);
            if (p) {
              u.is_private = p.is_private;
              u.posts_count = p.posts_count;
              u.followers_count = p.followers_count;
            }
          }
        }
      } catch {
        /* enrichment is best-effort */
      }
      return {
        users,
        total: Number(data?.total ?? 0),
      } as { users: AdminUser[]; total: number };
    },
    enabled,
  });

export const useAdminUserMutation = () => {
  const qc = useQueryClient();
  const { toast } = useToast();

  const updateProfile = useMutation({
    mutationFn: async ({ user_id, patch }: { user_id: string; patch: Record<string, any> }) => {
      // The generic /data PATCH on profiles works for admins (profiles has no
      // owner-column pin), but the follow-up admin_audit_log INSERT is
      // hard-denied server-side (DENY_WRITE_TABLES) and would reject the whole
      // mutation after the profile was already written. Audit is written by
      // the server on its own admin actions; skip the client-side insert.
      const { error } = await api.from('profiles').update(patch).eq('user_id', user_id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-staff'] });
      toast({ title: 'Profile updated' });
    },
    onError: (e: any) => toast({ title: 'Update failed', description: e.message, variant: 'destructive' }),
  });

  const setRole = useMutation({
    mutationFn: async ({ user_id, role, grant }: { user_id: string; role: 'moderator' | 'user'; grant: boolean }) => {
      const { error } = await api.functions.invoke('admin-users', {
        method: 'POST',
        body: { action: 'set_role', user_id, role, grant },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-staff'] });
      toast({ title: 'Role updated' });
    },
    onError: (e: any) => toast({ title: 'Role change failed', description: e.message, variant: 'destructive' }),
  });

  const deleteUser = useMutation({
    mutationFn: async ({ user_id }: { user_id: string }) => {
      const { error } = await api.functions.invoke('admin-users', {
        method: 'POST',
        body: { action: 'delete_user', user_id },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      toast({ title: 'User deleted' });
    },
    onError: (e: any) => toast({ title: 'Delete failed', description: e.message, variant: 'destructive' }),
  });

  return { updateProfile, setRole, deleteUser };
};

export const useAdminStaff = (enabled = true) =>
  useQuery({
    queryKey: ['admin-staff'],
    queryFn: async () => {
      const { data, error } = await api
        .from('user_roles')
        .select('user_id, role, created_at')
        .in('role', ['admin', 'moderator']);
      if (error) throw error;
      const userIds = Array.from(new Set((data ?? []).map((r) => r.user_id)));
      if (!userIds.length) return [];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .in('user_id', userIds);
      const profMap = new Map((profiles ?? []).map((p) => [p.user_id, p]));
      return (data ?? []).map((r) => ({
        user_id: r.user_id,
        role: r.role as 'admin' | 'moderator',
        created_at: r.created_at,
        profile: profMap.get(r.user_id),
      }));
    },
    enabled,
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRec = Record<string, any>;

const adminData = async (body: AnyRec) => {
  const { data, error } = await api.functions.invoke('admin-data', { method: 'POST', body });
  if (error) throw error;
  if ((data as AnyRec | null)?.error) throw new Error((data as AnyRec).error);
  return data as AnyRec;
};

/**
 * POST /admin/data dispatches on `dataset` FIRST and answers
 * 400 "Unknown dataset: undefined" when it is missing (server/src/routes/admin.ts).
 * Most panels only pass `{ action, ... }`, so default the dataset from the action
 * name instead of chasing every call site. Callers can always override `dataset`.
 */
const ACTION_DATASET: Record<string, string> = {
  end_live: 'live',
  delete_live: 'live',
  // Live rooms (routes/admin.ts dataset==='live_rooms').
  end_live_room: 'live_rooms',
  delete_live_room: 'live_rooms',
  toggle_product: 'commerce',
  set_order_status: 'commerce',
  set_promotion_status: 'promotions',
  review_verification: 'verification',
  set_verified: 'verification',
  upsert_plan: 'plans',
  toggle_plan: 'plans',
  // dataset 'plans' (routes/admin.ts) serves both upsert/toggle and delete for
  // platform plans; 'platform_plans' is rejected as an unknown dataset.
  delete_plan: 'plans',
  update_ticket: 'support',
  reply_ticket: 'support',
  upsert_help_article: 'support',
  toggle_help_article: 'support',
  // Moderation actions (routes/admin.ts dataset==='moderation').
  set_report_status: 'moderation',
  bulk_report_status: 'moderation',
  assign_report: 'moderation',
  set_report_priority: 'moderation',
  add_report_note: 'moderation',
  delete_content: 'moderation',
  toggle_comments: 'moderation',
  set_user_suspended: 'moderation',
  review_memorialization: 'memorialization',
};

export const adminAction = (body: AnyRec) =>
  adminData({ dataset: ACTION_DATASET[String(body?.action)] ?? body?.dataset, ...body });

export const useAdminAuditLog = (enabled = true) =>
  useQuery({
    queryKey: ['admin-audit-log'],
    queryFn: async () => (await adminData({ dataset: 'audit' })).entries ?? [],
    enabled,
  });

export const useAdminCommerce = (enabled = true) => {
  const query = useQuery({
    queryKey: ['admin-commerce'],
    queryFn: async () => await adminData({ dataset: 'commerce' }),
    enabled,
  });

  return {
    products: {
      data: query.data?.products ?? [],
      isLoading: query.isLoading,
    },
    orders: {
      data: query.data?.orders ?? [],
      isLoading: query.isLoading,
    },
  };
};

export const useAdminPromotions = (enabled = true) =>
  useQuery({
    queryKey: ['admin-promotions'],
    queryFn: async () => (await adminData({ dataset: 'promotions' })).promotions ?? [],
    enabled,
  });

export const useAdminLive = (enabled = true) =>
  useQuery({
    queryKey: ['admin-live'],
    // The live dataset responds with `{ lives }` (routes/admin.ts, dataset==='live').
    // Reading `.streams` silently yielded [] so the panel never listed any stream.
    queryFn: async () => (await adminData({ dataset: 'live' })).lives ?? [],
    enabled,
    refetchInterval: 30_000,
  });

/**
 * Normalized row for the admin Live Rooms panel. Field names follow the
 * `live_rooms` dataset (routes/admin.ts): rooms enriched with host
 * username/avatar, counts, and lifecycle timestamps. Every accessor keeps a
 * fallback because the server worker may ship slightly different column names.
 */
export type AdminLiveRoom = {
  id: string;
  host_id: string | null;
  title: string | null;
  status: string;
  listener_count: number;
  speaker_count: number;
  guest_count: number;
  scheduled_live_at: string | null;
  created_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  host_username: string | null;
  host_avatar_url: string | null;
};

export const useAdminLiveRooms = (enabled = true) =>
  useQuery({
    queryKey: ['admin-live-rooms'],
    queryFn: async () => {
      const d = await adminData({ dataset: 'live_rooms' });
      // Defensive: the dataset key might be `live_rooms` / `rooms` / `rows`.
      const rows = ((d?.live_rooms ?? d?.rooms ?? d?.rows ?? []) as Array<Record<string, any>>).map((r) => ({
        id: String(r.id ?? ''),
        host_id: (r.host_id as string | null) ?? null,
        title: (r.title as string | null) ?? null,
        status: String(r.status ?? 'unknown'),
        listener_count: Number(r.listener_count ?? r.listeners_count ?? r.participant_count ?? 0),
        speaker_count: Number(r.speaker_count ?? r.speakers_count ?? 0),
        guest_count: Number(r.guest_count ?? r.guests_count ?? 0),
        scheduled_live_at: (r.scheduled_live_at as string | null) ?? null,
        created_at: (r.created_at as string | null) ?? null,
        started_at: (r.started_at as string | null) ?? null,
        ended_at: (r.ended_at as string | null) ?? null,
        // Enrichment shapes vary: flat host_* columns or a nested profile.
        host_username:
          (r.host_username as string | null) ??
          (r.host?.username as string | null) ??
          (r.profile?.username as string | null) ??
          null,
        host_avatar_url:
          (r.host_avatar_url as string | null) ??
          (r.host?.avatar_url as string | null) ??
          (r.profile?.avatar_url as string | null) ??
          null,
      }));
      return rows as AdminLiveRoom[];
    },
    enabled,
    refetchInterval: 30_000,
  });

/**
 * POST /admin/data dataset 'revenue' answers with
 * `{ by_type: [{ type, total }], platform_fees, gift_volume }`
 * (server/src/routes/admin.ts). The old panel shape (giftFees/shopFees/
 * adSpend/series/recentTx/…) never existed server-side and rendered $NaN.
 */
export type AdminRevenue = {
  /** Sum of order_fees.platform_fee — the platform's cut of shop orders. */
  platformFees: number;
  /** Sum of gift_transactions.amount — gross gifting volume. */
  giftVolume: number;
  /** wallet_transactions grouped by type (signed totals). */
  byType: Array<{ type: string; total: number }>;
};

export const useAdminRevenue = (enabled = true) =>
  useQuery({
    queryKey: ['admin-revenue'],
    queryFn: async () => {
      const d = await adminData({ dataset: 'revenue' });
      return {
        platformFees: Number(d.platform_fees ?? 0),
        giftVolume: Number(d.gift_volume ?? 0),
        byType: ((d.by_type ?? []) as Array<{ type: unknown; total: unknown }>).map((r) => ({ type: String(r.type), total: Number(r.total ?? 0) })),
      } as AdminRevenue;
    },
    enabled,
  });

export type AdminInsights = {
  counts: Record<string, number>;
  deltas: { users: number; posts: number };
  trend: Array<{ date: string; label: string; signups: number; posts: number; reports: number; likes: number }>;
  topCreators: any[];
  newest: any[];
  recentAudit: any[];
};

export const useAdminInsights = (enabled = true) =>
  useQuery({
    queryKey: ['admin-insights'],
    queryFn: async () => (await adminData({ dataset: 'insights' })) as AdminInsights,
    enabled,
    staleTime: 30_000,
  });

export const useAdminVerification = (enabled = true) =>
  useQuery({
    queryKey: ['admin-verification'],
    queryFn: async () => await adminData({ dataset: 'verification' }),
    enabled,
  });

export const useAdminPlans = (enabled = true) =>
  useQuery({
    queryKey: ['admin-plans'],
    queryFn: async () => await adminData({ dataset: 'plans' }),
    enabled,
  });

export const useAdminSupport = (enabled = true) =>
  useQuery({
    queryKey: ['admin-support'],
    queryFn: async () => await adminData({ dataset: 'support' }),
    enabled,
  });

export const useAdminEngagement = (enabled = true) =>
  useQuery({
    queryKey: ['admin-engagement'],
    queryFn: async () => await adminData({ dataset: 'engagement' }),
    enabled,
  });

// ============================================================================
// Behavioral events / analytics (worker: event pipeline). The planned server
// datasets are `analytics` (or `events`) on POST /admin/data, and/or a
// `user_events` table on the generic read. Both are probed defensively; a 400
// "Unknown dataset" or 404 just means that surface isn't live yet.
// ============================================================================

/** Event-type list used for the empty state when the pipeline isn't live. */
export const PLANNED_EVENT_TYPES = [
  'app_open',
  'screen_view',
  'post_like',
  'post_comment',
  'follow',
  'dm_send',
  'search',
  'checkout',
  'subscription',
  'payout_request',
];

export type AdminAnalytics = {
  /** Event counts keyed by event_type (or flat rows {event_type, count}). */
  counts: Array<{ event_type: string; count: number }>;
  total: number;
  retention: Array<{ cohort: string; day: number; retained: number; pct: number }> | null;
  funnel: Array<{ step: string; users: number }> | null;
  live: boolean; // true only when the server returned real data
};

/**
 * POST /admin/data dataset 'analytics' | 'events' — either is accepted; both
 * are planned shapes and unknown datasets throw server-side, so failures are
 * swallowed into `live: false` empty state rather than an error screen.
 */
export const useAdminAnalytics = (enabled = true) =>
  useQuery({
    queryKey: ['admin-analytics'],
    queryFn: async (): Promise<AdminAnalytics> => {
      let d: AnyRec | null = null;
      for (const dataset of ['analytics', 'events']) {
        try {
          d = await adminData({ dataset });
          break;
        } catch {
          /* dataset not live yet — try the next candidate */
        }
      }
      if (!d) {
        // Fallback probe: generic user_events read (may 404 if table absent).
        try {
          const { data } = await api.from('user_events').select('event_type, created_at').order('created_at', { ascending: false }).limit(500);
          if (data?.length) {
            const byType = new Map<string, number>();
            for (const r of data as Array<Record<string, any>>) {
              const t = String(r.event_type ?? 'unknown');
              byType.set(t, (byType.get(t) ?? 0) + 1);
            }
            const counts = [...byType.entries()].map(([event_type, count]) => ({ event_type, count }));
            return { counts, total: counts.reduce((s, c) => s + c.count, 0), retention: null, funnel: null, live: true };
          }
        } catch {
          /* user_events table not provisioned yet */
        }
        return { counts: [], total: 0, retention: null, funnel: null, live: false };
      }
      // Server shapes vary by worker; normalize the common keys.
      const countRows = (d.event_counts ?? d.counts ?? d.by_type ?? []) as Array<Record<string, any>>;
      const counts = (Array.isArray(countRows) ? countRows : []).map((r) => ({
        event_type: String(r.event_type ?? r.type ?? r.event ?? 'unknown'),
        count: Number(r.count ?? r.total ?? 0),
      }));
      const retention = Array.isArray(d.retention) ? d.retention : null;
      const funnel = Array.isArray(d.funnel) ? d.funnel : null;
      return {
        counts,
        total: Number(d.total ?? counts.reduce((s, c) => s + c.count, 0)),
        retention,
        funnel,
        live: true,
      };
    },
    enabled,
    staleTime: 60_000,
  });

// ============================================================================
// Creator marketplace (worker: negotiation flow). marketplace_offers is a
// USER_SCOPED generic table server-side; admins read it through the generic
// /data route (rows may be RLS-limited until the server adds an admin
// dataset — the panel shows a clean empty state either way).
// ============================================================================

export type AdminMarketplaceOffer = {
  id: string;
  brand_id: string | null;
  creator_id: string | null;
  message: string | null;
  rate: number | null;
  status: string;
  // Negotiation-state extras the negotiation-flow worker may add; all optional.
  counterparty_id?: string | null;
  negotiation_state?: string | null;
  round?: number | null;
  created_at: string | null;
  updated_at: string | null;
  brand_username?: string | null;
  creator_username?: string | null;
};

export const useAdminMarketplaceOffers = (enabled = true) =>
  useQuery({
    queryKey: ['admin-marketplace-offers'],
    queryFn: async (): Promise<AdminMarketplaceOffer[]> => {
      // Preferred path: a dedicated admin dataset (planned). Falls back to the
      // generic read; both are wrapped so a missing endpoint yields [].
      try {
        const d = await adminData({ dataset: 'marketplace' });
        const rows = (d?.offers ?? d?.marketplace_offers ?? d?.rows ?? []) as Array<Record<string, any>>;
        if (rows.length) return normalizeOfferRows(rows);
      } catch {
        /* dataset not live — fall through to generic read */
      }
      const { data, error } = await api
        .from('marketplace_offers')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return normalizeOfferRows((data ?? []) as Array<Record<string, any>>);
    },
    enabled,
    refetchInterval: 60_000,
  });

function normalizeOfferRows(rows: Array<Record<string, any>>): AdminMarketplaceOffer[] {
  return rows.map((r) => ({
    id: String(r.id ?? ''),
    brand_id: (r.brand_id as string | null) ?? null,
    creator_id: (r.creator_id as string | null) ?? null,
    message: (r.message as string | null) ?? null,
    rate: r.rate != null ? Number(r.rate) : null,
    status: String(r.status ?? 'open'),
    counterparty_id: (r.counterparty_id as string | null) ?? null,
    negotiation_state: (r.negotiation_state as string | null) ?? null,
    round: r.round != null ? Number(r.round) : null,
    created_at: (r.created_at as string | null) ?? null,
    updated_at: (r.updated_at as string | null) ?? null,
    brand_username: (r.brand_username as string | null) ?? (r.brand as any)?.username ?? null,
    creator_username: (r.creator_username as string | null) ?? (r.creator as any)?.username ?? null,
  }));
}

/** Admin offer review: PATCH through the admin dataset if the worker shipped
 *  one; otherwise fall back to the generic owner-scoped PATCH (admins are only
 *  effective once the server grants an admin path — failures surface as toasts). */
export const adminUpdateOfferStatus = async (id: string, status: string) => {
  try {
    await adminData({ dataset: 'marketplace', action: 'set_offer_status', id, status });
    return;
  } catch {
    /* no admin dataset yet */
  }
  const { error } = await api.from('marketplace_offers').update({ status }).eq('id', id);
  if (error) throw error;
};

// ============================================================================
// Payments oversight (worker: payments processor). wallet_transactions is
// READ_SCOPED server-side (admins see their own rows only until a dedicated
// admin dataset lands); the revenue dataset already aggregates by type, so we
// use it for platform-wide topup/payout totals and attempt a generic read for
// the recent-activity feed (defensive — may be caller-scoped or absent).
// ============================================================================

export type AdminPaymentsSnapshot = {
  /** wallet_transactions grouped by type from dataset 'revenue' (platform-wide). */
  byType: Array<{ type: string; total: number }>;
  /** Recent topup/payout rows — empty when the generic read is scoped/missing. */
  recent: Array<Record<string, any>>;
  /** payout requests rows — empty when the generic read is scoped/missing. */
  payouts: Array<Record<string, any>>;
  scoped: boolean; // true when recent/payouts came back empty (RLS-scoped read)
};

export const useAdminPayments = (enabled = true) =>
  useQuery({
    queryKey: ['admin-payments'],
    queryFn: async (): Promise<AdminPaymentsSnapshot> => {
      // Platform-wide totals from the existing revenue dataset (live today).
      let byType: Array<{ type: string; total: number }> = [];
      try {
        const d = await adminData({ dataset: 'revenue' });
        byType = ((d.by_type ?? []) as Array<Record<string, any>>).map((r) => ({
          type: String(r.type),
          total: Number(r.total ?? 0),
        }));
      } catch {
        /* revenue dataset unavailable */
      }

      const readRows = async (table: string, filter?: Record<string, string>): Promise<Array<Record<string, any>>> => {
        try {
          let q = api.from(table).select('*').order('created_at', { ascending: false }).limit(100);
          if (filter?.type) q = q.eq('type', filter.type) as typeof q;
          const { data } = await q;
          return (data ?? []) as Array<Record<string, any>>;
        } catch {
          return [];
        }
      };

      const [recent, payouts] = await Promise.all([
        readRows('wallet_transactions'),
        readRows('payouts'),
      ]);
      return {
        byType,
        recent,
        payouts,
        scoped: recent.length === 0 && payouts.length === 0,
      };
    },
    enabled,
    refetchInterval: 60_000,
  });


