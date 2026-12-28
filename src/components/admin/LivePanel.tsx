import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminLive, adminAction } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';
import { Radio, Square, Trash2, Users } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { LiveDot, SectionCard } from './AdminWidgets';
import { ConfirmDialog } from './ConfirmDialog';

export const LivePanel: React.FC = () => {
  const qc = useQueryClient();
  const demoMode = useDemoMode();
  const { toast } = useToast();
  const [endTarget, setEndTarget] = useState<string | null>(null);

  const { data, isLoading } = useAdminLive();

  // The admin-data dataset route requires `dataset` on every action
  // (server/src/routes/admin.ts); omitting it returned 400 "Unknown dataset: undefined".
  const endStream = async (id: string) => {
    try {
      await adminAction({ dataset: 'live', action: 'end_live', id });
      qc.invalidateQueries({ queryKey: ['admin-live'] });
      qc.invalidateQueries({ queryKey: ['admin-insights'] });
      toast({ title: 'Stream ended' });
    } catch (e: any) {
      toast({ title: 'Failed', description: e.message, variant: 'destructive' });
    }
  };

  const removeStream = async (id: string) => {
    try {
      await adminAction({ dataset: 'live', action: 'delete_live', id });
      qc.invalidateQueries({ queryKey: ['admin-live'] });
      toast({ title: 'Stream removed' });
    } catch (e: any) {
      toast({ title: 'Failed', description: e.message, variant: 'destructive' });
    }
  };

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  // Server rows carry `status: 'live' | 'ended'` (no is_active column);
  // keep the is_active fallback for older cached/edge payloads.
  const isLive = (s: any) => s.status === 'live' || s.is_active === true;
  const live = (data ?? []).filter(isLive);
  const past = (data ?? []).filter((s: any) => !isLive(s));

  return (
    <div className="space-y-4">
      <SectionCard title="Live right now" subtitle={`${live.length} active stream${live.length === 1 ? '' : 's'}`} right={live.length ? <LiveDot /> : undefined}>
        {live.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody is streaming.</p>
        ) : (
          <div className="space-y-2">
            {live.map((s: any, idx: number) => (
              <div key={s.id} style={{ animationDelay: `${idx * 50}ms` }} className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap">
                <Radio className="w-4 h-4 text-destructive" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{s.title || 'Untitled stream'}</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <Users className="w-3 h-3" /> {s.viewers_peak ?? s.viewer_count ?? 0} watching · started {formatDistanceToNow(new Date(s.started_at ?? s.created_at), { addSuffix: true })}
                  </p>
                </div>
                <Button size="sm" variant="destructive" onClick={() => setEndTarget(s.id)}>
                  <Square className="w-4 h-4 mr-1" /> Force end
                </Button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard index={1} title="Past streams" subtitle="Recordings and ended broadcasts">
        {past.length === 0 ? (
          <p className="text-sm text-muted-foreground">No past streams.</p>
        ) : (
          <div className="space-y-2">
            {past.map((s: any, idx: number) => (
              <div key={s.id} style={{ animationDelay: `${idx * 40}ms` }} className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{s.title || 'Untitled stream'}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.viewers_peak ?? s.peak_viewer_count ?? s.viewer_count ?? 0} peak viewers · {formatDistanceToNow(new Date(s.created_at), { addSuffix: true })}
                  </p>
                </div>
                {s.replay_url && <Badge variant="secondary">Replay</Badge>}
                <Button size="sm" variant="outline" disabled={demoMode} title={demoMode ? DEMO_DELETE_MESSAGE : undefined} onClick={() => removeStream(s.id)}>
                  <Trash2 className="w-4 h-4 mr-1" /> Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <ConfirmDialog
        open={!!endTarget}
        onOpenChange={(o) => !o && setEndTarget(null)}
        title="Force end this stream?"
        description="The broadcast stops immediately for everyone watching."
        confirmLabel="End stream"
        destructive
        onConfirm={() => { if (endTarget) endStream(endTarget); setEndTarget(null); }}
      />
    </div>
  );
};
