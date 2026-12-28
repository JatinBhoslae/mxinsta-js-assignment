import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminAction } from '@/hooks/useAdmin';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertTriangle,
  Ban,
  CheckCheck,
  Clock,
  Flag,
  MessageSquareOff,
  MessageSquare,
  Search,
  Trash2,
  UserCheck,
  X,
  ArrowUpCircle,
  Inbox,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';

const STATUSES = ['pending', 'in_review', 'escalated', 'resolved', 'dismissed'] as const;
const PRIORITIES = ['urgent', 'high', 'normal', 'low'] as const;
const TARGETS = ['post', 'reel', 'comment', 'user'] as const;
const REASONS = [
  'Spam',
  'Nudity or sexual content',
  'Hate speech or symbols',
  'Violence or dangerous organizations',
  'Bullying or harassment',
  'False information',
  'Scam or fraud',
  'Intellectual property violation',
  'Other',
];

type Filters = {
  status: string;
  priority: string;
  target_type: string;
  reason: string;
  assignment: string;
  search: string;
  sort: string;
};

const DEFAULT_FILTERS: Filters = {
  status: 'pending',
  priority: 'all',
  target_type: 'all',
  reason: 'all',
  assignment: 'all',
  search: '',
  sort: 'newest',
};

const statusTone: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  in_review: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
  escalated: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
  resolved: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  dismissed: 'bg-muted text-muted-foreground border-border',
};

const priorityTone: Record<string, string> = {
  urgent: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
  high: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
  normal: 'bg-muted text-muted-foreground border-border',
  low: 'bg-muted/50 text-muted-foreground border-border',
};

const label = (s: string) => s.replace(/_/g, ' ');

// Flat shapes returned by the `moderation` dataset and the enrichment reads
// (routes/admin.ts dataset==='moderation'). The panel previously expected a
// nested { reporter, owner, assignee, target, notes } payload the server never
// sent; these are built client-side below.
type ModProfile = { user_id: string; username: string; avatar_url: string | null; is_suspended?: boolean };
type ModReport = {
  id: string;
  reporter_id: string | null;
  target_type: string;
  target_id: string | null;
  reason: string;
  details: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  resolution_note: string | null;
  created_at: string;
  reporter_username?: string | null;
  reporter_avatar?: string | null;
};
type ModNote = { id: string; report_id: string; author_id: string | null; body: string; created_at: string };
type ModTargetPost = { id: string; caption: string | null; likes_count: number | null; comments_disabled: boolean; user_id: string };
// A ModReport enriched client-side with the nested shapes the panel renders.
type EnrichedReport = ModReport & {
  reporter: ModProfile | null;
  owner: ModProfile | null;
  assignee: ModProfile | null;
  missing: boolean;
  target: { preview: string | null; likes_count: number | null; comments_disabled: boolean } | null;
  notes: Array<ModNote & { author: ModProfile | null }>;
};

const UserChip: React.FC<{ profile: ModProfile | null; fallback?: string }> = ({ profile, fallback = 'Unknown' }) => (
  <span className="inline-flex items-center gap-1.5 min-w-0">
    <Avatar className="w-5 h-5">
      <AvatarImage src={profile?.avatar_url ?? undefined} alt={profile?.username ?? fallback} />
      <AvatarFallback className="text-[9px]">{(profile?.username ?? '?').slice(0, 2)}</AvatarFallback>
    </Avatar>
    <span className="truncate text-xs">{profile ? `@${profile.username}` : fallback}</span>
  </span>
);

export const ModerationPanel: React.FC = () => {
  const qc = useQueryClient();
  const demoMode = useDemoMode();
  const { toast } = useToast();
  const { user: caller } = useAuth();
  const callerId: string | undefined = caller?.id;
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [searchDraft, setSearchDraft] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [openReport, setOpenReport] = useState<EnrichedReport | null>(null);
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');
  const [confirm, setConfirm] = useState<null | { title: string; description: string; label: string; run: () => void }>(null);

  // The server dataset answers `{ reports }` with FLAT rows (reporter_username/
  // reporter_avatar joined; no stats/byReason/moderators/callerId payload —
  // routes/admin.ts dataset==='moderation'). Enrich client-side: fetch the
  // referenced profiles, targets and notes, then apply the panel filters.
  const rawQuery = useQuery({
    queryKey: ['admin-moderation-reports'],
    queryFn: async () => {
      const { data, error } = await api.functions.invoke('admin-data', {
        method: 'POST',
        body: { dataset: 'moderation' },
      });
      if (error) throw error;
      const payload = data as { error?: unknown; reports?: ModReport[] } | null;
      if (payload?.error) throw new Error(String(payload.error));
      return (payload?.reports ?? []) as ModReport[];
    },
  });
  const rawReports = useMemo(() => rawQuery.data ?? [], [rawQuery.data]);

  const userIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rawReports) {
      if (r.reporter_id) ids.add(r.reporter_id);
      if (r.target_type === 'user' && r.target_id) ids.add(r.target_id);
      if (r.assigned_to) ids.add(r.assigned_to);
    }
    return Array.from(ids);
  }, [rawReports]);

  const { data: profiles } = useQuery({
    queryKey: ['admin-moderation-profiles', userIds.join(',')],
    queryFn: async () => {
      if (!userIds.length) return [] as ModProfile[];
      const { data, error } = await api
        .from('profiles')
        .select('user_id, username, avatar_url, is_suspended')
        .in('user_id', userIds);
      if (error) throw error;
      return (data ?? []) as ModProfile[];
    },
    enabled: userIds.length > 0,
  });

  const { data: notes } = useQuery({
    queryKey: ['admin-moderation-notes'],
    queryFn: async () => {
      const { data, error } = await api
        .from('report_notes')
        .select('id, report_id, author_id, body, created_at');
      if (error) throw error;
      return (data ?? []) as ModNote[];
    },
  });

  // Target previews: the moderation dataset carries no target payload, so pull
  // the reported posts (the common case) for captions/stats. Reels/comments and
  // deleted content fall back to `missing`.
  const targetPostIds = useMemo(
    () => rawReports.filter((r) => r.target_type === 'post' && r.target_id).map((r) => r.target_id as string),
    [rawReports],
  );
  const { data: targetPosts } = useQuery({
    queryKey: ['admin-moderation-targets', targetPostIds.join(',')],
    queryFn: async () => {
      if (!targetPostIds.length) return [] as ModTargetPost[];
      const { data, error } = await api
        .from('posts')
        .select('id, caption, likes_count, comments_disabled, user_id')
        .in('id', targetPostIds);
      if (error) throw error;
      return (data ?? []) as ModTargetPost[];
    },
    enabled: targetPostIds.length > 0,
  });

  const profileById = useMemo(() => {
    const m = new Map<string, ModProfile>();
    for (const p of profiles ?? []) m.set(p.user_id, p);
    return m;
  }, [profiles]);

  const reports: EnrichedReport[] = useMemo(() => {
    const postById = new Map<string, ModTargetPost>((targetPosts ?? []).map((p) => [p.id, p]));
    const noteByReport = new Map<string, ModNote[]>();
    for (const n of notes ?? []) {
      const list = noteByReport.get(n.report_id) ?? [];
      list.push(n);
      noteByReport.set(n.report_id, list);
    }
    const chip = (id: string | null | undefined): ModProfile | null => {
      if (!id) return null;
      const p = profileById.get(id);
      return p ? { user_id: p.user_id, username: p.username, avatar_url: p.avatar_url, is_suspended: p.is_suspended } : null;
    };

    return rawReports
      .map((r): EnrichedReport => {
        const targetPost = r.target_type === 'post' ? postById.get(r.target_id as string) : undefined;
        return {
          ...r,
          reporter: chip(r.reporter_id) ?? { user_id: r.reporter_id ?? '', username: r.reporter_username ?? 'deleted user', avatar_url: r.reporter_avatar ?? null },
          owner: r.target_type === 'user' ? chip(r.target_id) : targetPost ? chip(targetPost.user_id) : null,
          assignee: chip(r.assigned_to),
          missing: r.target_type === 'post' ? !targetPost : r.target_type !== 'user' && !chip(r.target_id),
          target: targetPost
            ? { preview: targetPost.caption, likes_count: targetPost.likes_count, comments_disabled: targetPost.comments_disabled }
            : r.target_type === 'user' && chip(r.target_id)
              ? { preview: `@${chip(r.target_id)?.username ?? 'user'}`, likes_count: null, comments_disabled: false }
              : null,
          notes: (noteByReport.get(r.id) ?? []).map((n) => ({ ...n, author: chip(n.author_id) })),
        };
      })
      .filter((r) => {
        if (filters.status !== 'all' && r.status !== filters.status) return false;
        if (filters.priority !== 'all' && r.priority !== filters.priority) return false;
        if (filters.target_type !== 'all' && r.target_type !== filters.target_type) return false;
        if (filters.reason !== 'all' && r.reason !== filters.reason) return false;
        if (filters.assignment === 'me' && r.assigned_to !== callerId) return false;
        if (filters.assignment === 'unassigned' && r.assigned_to) return false;
        if (filters.assignment === 'assigned' && !r.assigned_to) return false;
        if (filters.search) {
          const q = filters.search.toLowerCase();
          if (!(r.reason ?? '').toLowerCase().includes(q) && !(r.details ?? '').toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = new Date(a.created_at).getTime();
        const db = new Date(b.created_at).getTime();
        return filters.sort === 'oldest' ? da - db : db - da;
      });
  }, [rawReports, profileById, notes, targetPosts, filters, callerId]);

  const isLoading = rawQuery.isLoading;
  const isFetching = rawQuery.isFetching;

  const stats = useMemo(() => {
    const now = Date.now();
    const open = rawReports.filter((r) => ['pending', 'in_review', 'escalated'].includes(r.status));
    const byReason: Record<string, number> = {};
    for (const r of rawReports) byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
    return {
      pending: rawReports.filter((r) => r.status === 'pending').length,
      in_review: rawReports.filter((r) => r.status === 'in_review').length,
      escalated: rawReports.filter((r) => r.status === 'escalated').length,
      unassigned: open.filter((r) => !r.assigned_to).length,
      mine: open.filter((r) => r.assigned_to === callerId).length,
      urgent: open.filter((r) => r.priority === 'urgent').length,
      overdue: open.filter((r) => now - new Date(r.created_at).getTime() > 48 * 3600 * 1000).length,
      avgOpenAgeHours: open.length
        ? Math.round(open.reduce((s, r) => s + (now - new Date(r.created_at).getTime()), 0) / open.length / 3600000)
        : 0,
      byReason,
    };
  }, [rawReports, callerId]);

  const moderators = useMemo(() => {
    const openBy = new Map<string, number>();
    for (const r of rawReports) {
      if (!['pending', 'in_review', 'escalated'].includes(r.status) || !r.assigned_to) continue;
      openBy.set(r.assigned_to, (openBy.get(r.assigned_to) ?? 0) + 1);
    }
    return Array.from(openBy.entries()).map(([user_id, openCount]) => ({
      user_id,
      openCount,
      role: 'moderator',
      profile: profileById.get(user_id) ?? null,
    }));
  }, [rawReports, profileById]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin-moderation-reports'] });
    qc.invalidateQueries({ queryKey: ['admin-moderation-notes'] });
    qc.invalidateQueries({ queryKey: ['admin-insights'] });
  };

  const mutate = useMutation({
    mutationFn: (body: Record<string, any>) => adminAction(body),
    onSuccess: (_d, vars: any) => {
      refresh();
      toast({ title: 'Moderation updated', description: label(String(vars.action)) });
    },
    onError: (e: any) => toast({ title: 'Action failed', description: e.message, variant: 'destructive' }),
  });

  const openCount = (stats.pending ?? 0) + (stats.in_review ?? 0) + (stats.escalated ?? 0);

  const reasonRows = useMemo(() => {
    const entries = Object.entries((stats.byReason ?? {}) as Record<string, number>);
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return entries.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([reason, count]) => ({ reason, count, pct: (count / max) * 100 }));
  }, [stats.byReason]);

  const set = (patch: Partial<Filters>) => {
    setSelected([]);
    setFilters((f) => ({ ...f, ...patch }));
  };

  const toggleSelect = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const bulk = (status: string) =>
    mutate.mutate({ action: 'bulk_report_status', ids: selected, status }, { onSuccess: () => setSelected([]) });

  const kpis = [
    { label: 'Open queue', value: openCount, icon: Inbox, tone: 'text-primary' },
    { label: 'Unassigned', value: stats.unassigned ?? 0, icon: Flag, tone: 'text-amber-500' },
    { label: 'Assigned to me', value: stats.mine ?? 0, icon: UserCheck, tone: 'text-blue-500' },
    { label: 'Urgent', value: stats.urgent ?? 0, icon: AlertTriangle, tone: 'text-red-500' },
    { label: 'Overdue >48h', value: stats.overdue ?? 0, icon: Clock, tone: 'text-orange-500' },
    { label: 'Avg age (h)', value: stats.avgOpenAgeHours ?? 0, icon: Clock, tone: 'text-muted-foreground' },
  ];

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((k) => (
          <Card key={k.label} className="p-3 animate-fade-in">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <k.icon className={`w-4 h-4 ${k.tone}`} /> {k.label}
            </div>
            <div className="text-2xl font-semibold mt-1">{k.value}</div>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {/* Reasons breakdown */}
        <Card className="p-4 lg:col-span-1">
          <h3 className="text-sm font-semibold mb-3">Why content is reported</h3>
          {reasonRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">No reports yet.</p>
          ) : (
            <div className="space-y-2">
              {reasonRows.map((r) => (
                <div key={r.reason}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="truncate pr-2">{r.reason}</span>
                    <span className="text-muted-foreground">{r.count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${r.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          <h3 className="text-sm font-semibold mt-5 mb-2">Moderator workload</h3>
          <div className="space-y-2">
            {moderators.length === 0 && <p className="text-xs text-muted-foreground">No moderators yet.</p>}
            {moderators.map((m) => (
              <div key={m.user_id} className="flex items-center justify-between gap-2">
                <UserChip profile={m.profile} />
                <span className="text-xs text-muted-foreground">
                  {m.openCount} open · {m.role}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Queue */}
        <div className="lg:col-span-2 space-y-3">
          {/* Filters */}
          <Card className="p-3 space-y-3">
            <div className="flex gap-2 flex-wrap items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="Search reason or details…"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && set({ search: searchDraft })}
                />
              </div>
              <Button size="sm" variant="outline" onClick={() => set({ search: searchDraft })}>Search</Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearchDraft('');
                  setFilters(DEFAULT_FILTERS);
                }}
              >
                Reset
              </Button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              <Select value={filters.status} onValueChange={(v) => set({ status: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{label(s)}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filters.priority} onValueChange={(v) => set({ priority: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Priority" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any priority</SelectItem>
                  {PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filters.target_type} onValueChange={(v) => set({ target_type: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All content</SelectItem>
                  {TARGETS.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filters.reason} onValueChange={(v) => set({ reason: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Reason" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any reason</SelectItem>
                  {REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filters.assignment} onValueChange={(v) => set({ assignment: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Assignment" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Anyone</SelectItem>
                  <SelectItem value="me">Assigned to me</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  <SelectItem value="assigned">Assigned</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filters.sort} onValueChange={(v) => set({ sort: v })}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Sort" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest first</SelectItem>
                  <SelectItem value="oldest">Oldest first</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selected.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap border-t pt-3 animate-fade-in">
                <span className="text-xs text-muted-foreground">{selected.length} selected</span>
                <Button size="sm" variant="outline" onClick={() => bulk('in_review')}>Mark in review</Button>
                <Button size="sm" variant="outline" onClick={() => bulk('escalated')}>Escalate</Button>
                <Button size="sm" variant="outline" onClick={() => bulk('dismissed')}>Dismiss</Button>
                <Button size="sm" onClick={() => bulk('resolved')}><CheckCheck className="w-4 h-4 mr-1" /> Resolve</Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
              </div>
            )}
          </Card>

          {/* List */}
          {isLoading ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}</div>
          ) : reports.length === 0 ? (
            <Card className="p-10 text-center text-muted-foreground">
              <Flag className="w-8 h-8 mx-auto mb-2 opacity-40" />
              No reports match these filters.
            </Card>
          ) : (
            <div className={`space-y-2 ${isFetching ? 'opacity-70' : ''}`}>
              {reports.map((r) => (
                <Card key={r.id} className="p-3 hover:shadow-sm transition-shadow animate-fade-in">
                  <div className="flex gap-3">
                    <Checkbox checked={selected.includes(r.id)} onCheckedChange={() => toggleSelect(r.id)} className="mt-1" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <Badge variant="outline" className={`capitalize ${statusTone[r.status] ?? ''}`}>{label(r.status)}</Badge>
                        <Badge variant="outline" className={`capitalize ${priorityTone[r.priority] ?? ''}`}>{r.priority}</Badge>
                        <Badge variant="outline" className="capitalize">{r.target_type}</Badge>
                        {r.missing && <Badge variant="secondary">content deleted</Badge>}
                        <span className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}
                        </span>
                      </div>

                      <button className="text-left w-full" onClick={() => { setOpenReport(r); setNote(''); setResolution(r.resolution_note ?? ''); }}>
                        <p className="text-sm font-medium">{r.reason}</p>
                        {r.details && <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{r.details}</p>}
                        {r.target?.preview && (
                          <p className="text-xs mt-1 rounded bg-muted/60 px-2 py-1 line-clamp-2">“{r.target.preview}”</p>
                        )}
                      </button>

                      <div className="flex items-center gap-3 flex-wrap mt-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">by <UserChip profile={r.reporter} fallback="deleted user" /></span>
                        {r.owner && <span className="flex items-center gap-1">against <UserChip profile={r.owner} /></span>}
                        <span className="flex items-center gap-1">
                          {r.assignee ? <>assigned <UserChip profile={r.assignee} /></> : <span className="text-amber-600 dark:text-amber-400">unassigned</span>}
                        </span>
                        {r.notes?.length > 0 && <span>{r.notes.length} note{r.notes.length > 1 ? 's' : ''}</span>}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0">
                      {!r.assigned_to && (
                        <Button size="sm" variant="outline" onClick={() => mutate.mutate({ action: 'assign_report', id: r.id, assigned_to: callerId })}>
                          <UserCheck className="w-4 h-4 mr-1" /> Claim
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => { setOpenReport(r); setNote(''); setResolution(r.resolution_note ?? ''); }}>
                        Review
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Review drawer */}
      <Sheet open={!!openReport} onOpenChange={(o) => !o && setOpenReport(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          {openReport && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <Flag className="w-4 h-4" /> {openReport.reason}
                </SheetTitle>
                <SheetDescription>
                  {openReport.target_type} reported {formatDistanceToNow(new Date(openReport.created_at), { addSuffix: true })}
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-4 mt-4">
                <div className="flex gap-2 flex-wrap">
                  <Badge variant="outline" className={`capitalize ${statusTone[openReport.status] ?? ''}`}>{label(openReport.status)}</Badge>
                  <Badge variant="outline" className={`capitalize ${priorityTone[openReport.priority] ?? ''}`}>{openReport.priority}</Badge>
                </div>

                {openReport.details && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Reporter details</p>
                    <p className="text-sm">{openReport.details}</p>
                  </div>
                )}

                <Card className="p-3">
                  <p className="text-xs text-muted-foreground mb-1">Reported {openReport.target_type}</p>
                  {openReport.missing ? (
                    <p className="text-sm text-muted-foreground">This content no longer exists.</p>
                  ) : (
                    <>
                      <p className="text-sm break-words">“{openReport.target?.preview}”</p>
                      <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                        <UserChip profile={openReport.owner} />
                        {openReport.target?.likes_count != null && <span>{openReport.target.likes_count} likes</span>}
                        {openReport.target?.comments_disabled && <Badge variant="secondary">comments off</Badge>}
                      </div>
                    </>
                  )}
                </Card>

                {/* Controls */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Priority</p>
                    <Select
                      value={openReport.priority}
                      onValueChange={(v) => {
                        setOpenReport({ ...openReport, priority: v });
                        mutate.mutate({ action: 'set_report_priority', id: openReport.id, priority: v });
                      }}
                    >
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Assigned moderator</p>
                    <Select
                      value={openReport.assigned_to ?? 'none'}
                      onValueChange={(v) => {
                        setOpenReport({ ...openReport, assigned_to: v === 'none' ? null : v });
                        mutate.mutate({ action: 'assign_report', id: openReport.id, assigned_to: v === 'none' ? null : v });
                      }}
                    >
                      <SelectTrigger className="h-9"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Unassigned</SelectItem>
                        {moderators.map((m) => (
                          <SelectItem key={m.user_id} value={m.user_id}>
                            {m.profile ? `@${m.profile.username}` : m.user_id.slice(0, 8)} · {m.role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground mb-1">Resolution note (why this action was taken)</p>
                  <Textarea rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Explain the decision…" />
                </div>

                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="outline" onClick={() => mutate.mutate({ action: 'set_report_status', id: openReport.id, status: 'in_review', resolution_note: resolution })}>
                    In review
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => mutate.mutate({ action: 'set_report_status', id: openReport.id, status: 'escalated', resolution_note: resolution })}>
                    <ArrowUpCircle className="w-4 h-4 mr-1" /> Escalate
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => mutate.mutate({ action: 'set_report_status', id: openReport.id, status: 'dismissed', resolution_note: resolution, action_taken: 'No violation' })}>
                    <X className="w-4 h-4 mr-1" /> Dismiss
                  </Button>
                  <Button size="sm" onClick={() => mutate.mutate({ action: 'set_report_status', id: openReport.id, status: 'resolved', resolution_note: resolution, action_taken: 'Reviewed' })}>
                    <CheckCheck className="w-4 h-4 mr-1" /> Resolve
                  </Button>
                </div>

                {/* Enforcement */}
                <Card className="p-3 space-y-2">
                  <p className="text-xs font-medium">Enforcement</p>
                  <div className="flex gap-2 flex-wrap">
                    {(openReport.target_type === 'post' || openReport.target_type === 'reel') && !openReport.missing && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          mutate.mutate({
                            // toggle_comments expects { post_id, disabled } (routes/admin.ts).
                            action: 'toggle_comments',
                            post_id: openReport.target_id,
                            disabled: !openReport.target?.comments_disabled,
                          })
                        }
                      >
                        {openReport.target?.comments_disabled ? <><MessageSquare className="w-4 h-4 mr-1" /> Enable comments</> : <><MessageSquareOff className="w-4 h-4 mr-1" /> Disable comments</>}
                      </Button>
                    )}
                    {openReport.target_type !== 'user' && !openReport.missing && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={demoMode}
                        title={demoMode ? DEMO_DELETE_MESSAGE : undefined}
                        onClick={() =>
                          setConfirm({
                            title: `Delete this ${openReport.target_type}?`,
                            description: 'The content is removed for everyone and the report is marked resolved.',
                            label: 'Delete content',
                            run: () =>
                              mutate.mutate({
                                // delete_content expects { target_type, target_id } (routes/admin.ts).
                                action: 'delete_content',
                                target_type: openReport.target_type,
                                target_id: openReport.target_id,
                                report_id: openReport.id,
                              }, { onSuccess: () => setOpenReport(null) }),
                          })
                        }
                      >
                        <Trash2 className="w-4 h-4 mr-1" /> Delete {openReport.target_type}
                      </Button>
                    )}
                    {openReport.owner && (
                      <Button
                        size="sm"
                        variant={openReport.owner.is_suspended ? 'outline' : 'destructive'}
                        onClick={() =>
                          setConfirm({
                            title: openReport.owner.is_suspended ? 'Restore this account?' : 'Suspend this account?',
                            description: openReport.owner.is_suspended
                              ? 'The account regains access to the platform.'
                              : 'The account is suspended and the report is marked resolved.',
                            label: openReport.owner.is_suspended ? 'Restore account' : 'Suspend account',
                            run: () =>
                              mutate.mutate({
                                // set_user_suspended reads { suspended } (routes/admin.ts).
                                action: 'set_user_suspended',
                                id: openReport.owner.user_id,
                                suspended: !openReport.owner.is_suspended,
                                report_id: openReport.id,
                              }, { onSuccess: () => setOpenReport(null) }),
                          })
                        }
                      >
                        <Ban className="w-4 h-4 mr-1" /> {openReport.owner.is_suspended ? 'Restore' : 'Suspend'} @{openReport.owner.username}
                      </Button>
                    )}
                  </div>
                </Card>

                {/* Notes */}
                <div>
                  <p className="text-xs font-medium mb-2">Internal notes</p>
                  <div className="space-y-2 mb-2">
                    {(openReport.notes ?? []).length === 0 && (
                      <p className="text-xs text-muted-foreground">No notes yet.</p>
                    )}
                    {(openReport.notes ?? []).map((n: any) => (
                      <div key={n.id} className="rounded-md bg-muted/60 p-2">
                        <div className="flex items-center gap-2 mb-1">
                          <UserChip profile={n.author} />
                          <span className="text-[10px] text-muted-foreground">
                            {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                          </span>
                        </div>
                        <p className="text-xs">{n.body}</p>
                      </div>
                    ))}
                  </div>
                  <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note for other moderators…" />
                  <Button
                    size="sm"
                    className="mt-2"
                    disabled={!note.trim()}
                    onClick={() => mutate.mutate({ action: 'add_report_note', id: openReport.id, body: note }, { onSuccess: () => setNote('') })}
                  >
                    Add note
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description ?? ''}
        confirmLabel={confirm?.label ?? 'Confirm'}
        destructive
        onConfirm={() => {
          confirm?.run();
          setConfirm(null);
        }}
      />
    </div>
  );
};
