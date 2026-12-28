import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Square, Trash2, Users, Mic, Radio, CalendarClock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';
import { adminAction, useAdminLiveRooms, type AdminLiveRoom } from '@/hooks/useAdmin';
import { LiveDot, SectionCard } from './AdminWidgets';
import { ConfirmDialog } from './ConfirmDialog';

type StatusFilter = 'all' | 'live' | 'scheduled' | 'ended';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'ended', label: 'Ended' },
];

/**
 * Normalize status: the live_rooms dataset may report 'live' | 'ended' |
 * 'scheduled', possibly with casing variants. Treat anything live-ish as live.
 */
const normalizeStatus = (s: string): 'live' | 'scheduled' | 'ended' => {
  const v = (s ?? '').toLowerCase();
  if (v === 'live' || v === 'in_progress' || v === 'active' || v === 'ongoing') return 'live';
  if (v === 'scheduled' || v === 'upcoming' || v === 'pending') return 'scheduled';
  return 'ended';
};

const statusBadge = (status: 'live' | 'scheduled' | 'ended') => {
  if (status === 'live') {
    return (
      <Badge className="bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white border-0 gap-1.5">
        <LiveDot className="[&>span]:bg-white" /> Live
      </Badge>
    );
  }
  if (status === 'scheduled') {
    return <Badge variant="secondary" className="capitalize"><CalendarClock className="w-3 h-3 mr-1" /> Scheduled</Badge>;
  }
  return <Badge variant="outline" className="capitalize">Ended</Badge>;
};

/**
 * Admin management surface for live rooms (dataset 'live_rooms', routes/admin.ts).
 * End/Delete actions flow through adminAction, which auto-injects the dataset
 * from ACTION_DATASET (useAdmin.ts).
 */
export const LiveRoomsPanel: React.FC = () => {
  const qc = useQueryClient();
  const demoMode = useDemoMode();
  const { toast } = useToast();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [endTarget, setEndTarget] = useState<AdminLiveRoom | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminLiveRoom | null>(null);

  const { data, isLoading } = useAdminLiveRooms();

  const endRoom = async (id: string) => {
    try {
      await adminAction({ action: 'end_live_room', id });
      qc.invalidateQueries({ queryKey: ['admin-live-rooms'] });
      qc.invalidateQueries({ queryKey: ['admin-insights'] });
      toast({ title: 'Room ended' });
    } catch (e: any) {
      toast({ title: 'Failed to end room', description: e.message, variant: 'destructive' });
    }
  };

  const deleteRoom = async (id: string) => {
    try {
      await adminAction({ action: 'delete_live_room', id });
      qc.invalidateQueries({ queryKey: ['admin-live-rooms'] });
      toast({ title: 'Room deleted' });
    } catch (e: any) {
      toast({ title: 'Failed to delete room', description: e.message, variant: 'destructive' });
    }
  };

  const rooms = useMemo(() => (data ?? []).map((r) => ({ ...r, normalized: normalizeStatus(r.status) })), [data]);

  const counts = useMemo(
    () => ({
      live: rooms.filter((r) => r.normalized === 'live').length,
      scheduled: rooms.filter((r) => r.normalized === 'scheduled').length,
      ended: rooms.filter((r) => r.normalized === 'ended').length,
    }),
    [rooms],
  );

  const visible = filter === 'all' ? rooms : rooms.filter((r) => r.normalized === filter);

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  return (
    <div className="space-y-4">
      {/* Counts + status filter */}
      <div className="flex items-center justify-between gap-3 flex-wrap animate-fade-in">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {counts.live > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <LiveDot /> {counts.live} live
            </span>
          )}
          <span>{counts.scheduled} scheduled</span>
          <span>·</span>
          <span>{counts.ended} ended</span>
        </div>
        <div className="flex gap-1">
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              size="sm"
              variant={filter === f.key ? 'default' : 'outline'}
              onClick={() => setFilter(f.key)}
              className={filter === f.key && f.key === 'live' ? 'bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] hover:opacity-90 text-white' : undefined}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <SectionCard
        title="Live rooms"
        subtitle={`${visible.length} room${visible.length === 1 ? '' : 's'}`}
        right={counts.live > 0 ? <LiveDot /> : undefined}
      >
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">No rooms match this filter.</p>
        ) : (
          <div className="space-y-2">
            {visible.map((r, idx) => (
              <div
                key={r.id}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap"
              >
                <Avatar className="w-9 h-9 shrink-0">
                  <AvatarImage src={r.host_avatar_url ?? undefined} alt={r.host_username ?? 'host'} />
                  <AvatarFallback className="bg-muted text-xs">
                    {(r.host_username ?? '?').slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{r.title || 'Untitled room'}</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                    {r.host_username && <span>@{r.host_username}</span>}
                    <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" /> {r.listener_count}</span>
                    <span className="inline-flex items-center gap-1"><Mic className="w-3 h-3" /> {r.speaker_count + r.guest_count}</span>
                    {r.normalized === 'scheduled' && r.scheduled_live_at && (
                      <span className="inline-flex items-center gap-1"><Radio className="w-3 h-3" /> {new Date(r.scheduled_live_at).toLocaleString()}</span>
                    )}
                    {r.normalized === 'live' && (r.started_at ?? r.created_at) && (
                      <span>started {new Date(r.started_at ?? r.created_at!).toLocaleTimeString()}</span>
                    )}
                    {r.normalized === 'ended' && r.ended_at && <span>ended {new Date(r.ended_at).toLocaleString()}</span>}
                  </p>
                </div>
                {statusBadge(r.normalized)}
                {r.normalized === 'live' && (
                  <Button size="sm" variant="destructive" onClick={() => setEndTarget(r)}>
                    <Square className="w-4 h-4 mr-1" /> End
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={demoMode}
                  title={demoMode ? DEMO_DELETE_MESSAGE : undefined}
                  onClick={() => setDeleteTarget(r)}
                >
                  <Trash2 className="w-4 h-4 mr-1" /> Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <ConfirmDialog
        open={!!endTarget}
        onOpenChange={(o) => !o && setEndTarget(null)}
        title="End this live room?"
        description="The room closes immediately for everyone inside."
        confirmLabel="End room"
        destructive
        onConfirm={() => { if (endTarget) endRoom(endTarget.id); }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete this room permanently?"
        description="This removes the room record. This cannot be undone."
        confirmLabel="Delete room"
        destructive
        onConfirm={() => { if (deleteTarget) deleteRoom(deleteTarget.id); }}
      />
    </div>
  );
};