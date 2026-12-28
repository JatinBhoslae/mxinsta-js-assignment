import React from 'react';
import { Activity, BarChart3, Users, TrendingUp } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useAdminAnalytics, PLANNED_EVENT_TYPES } from '@/hooks/useAdmin';
import { SectionCard } from './AdminWidgets';

/**
 * Behavioral events / analytics surface (worker: event pipeline).
 * Renders real counts + retention/funnel when the analytics/events admin
 * dataset or the user_events table is live; otherwise a clean empty state
 * listing the planned event types the pipeline is expected to emit.
 */
export const EventsPanel: React.FC = () => {
  const { data, isLoading } = useAdminAnalytics();

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  if (!data?.live || (!data.counts.length && !data.retention && !data.funnel)) {
    return (
      <div className="space-y-4">
        <SectionCard
          title="Behavioral events"
          subtitle="Awaiting the event pipeline"
          right={<Activity className="w-4 h-4 text-muted-foreground" />}
        >
          <p className="text-sm text-muted-foreground">
            No event data yet. The <code>user_events</code> pipeline and its{' '}
            <code>/admin/data</code> analytics dataset (retention + funnels) are
            being deployed — this panel will populate automatically once live.
          </p>
        </SectionCard>
        <SectionCard
          title="Expected event types"
          subtitle="Planned taxonomy for the pipeline"
          right={<BarChart3 className="w-4 h-4 text-muted-foreground" />}
        >
          <div className="flex flex-wrap gap-2">
            {PLANNED_EVENT_TYPES.map((t) => (
              <Badge key={t} variant="outline" className="font-mono text-[11px]">
                {t}
              </Badge>
            ))}
          </div>
        </SectionCard>
      </div>
    );
  }

  const max = Math.max(...data.counts.map((c) => c.count), 1);

  return (
    <div className="space-y-4">
      <SectionCard
        title="Event volume"
        subtitle={`${data.total.toLocaleString()} events across ${data.counts.length} type${data.counts.length === 1 ? '' : 's'}`}
        right={<Activity className="w-4 h-4 text-muted-foreground" />}
      >
        <div className="space-y-2">
          {data.counts
            .slice()
            .sort((a, b) => b.count - a.count)
            .slice(0, 20)
            .map((c) => (
              <div key={c.event_type} className="flex items-center gap-3">
                <span className="w-40 shrink-0 truncate text-xs font-mono text-muted-foreground">{c.event_type}</span>
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#F05000] via-[#F02828] to-[#5000A0]"
                    style={{ width: `${Math.max(2, (c.count / max) * 100)}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right text-xs tabular-nums">{c.count.toLocaleString()}</span>
              </div>
            ))}
        </div>
      </SectionCard>

      {data.funnel && data.funnel.length > 0 && (
        <SectionCard title="Funnel" subtitle="Step-through conversion" right={<TrendingUp className="w-4 h-4 text-muted-foreground" />}>
          <div className="space-y-2">
            {data.funnel.map((s) => (
              <div key={s.step} className="flex items-center justify-between gap-3 p-2 rounded-lg border">
                <span className="text-sm">{s.step}</span>
                <span className="text-sm tabular-nums font-medium">{s.users.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {data.retention && data.retention.length > 0 && (
        <SectionCard title="Retention" subtitle="Cohort retention curve" right={<Users className="w-4 h-4 text-muted-foreground" />}>
          <div className="space-y-2">
            {data.retention.slice(0, 30).map((r, i) => (
              <div key={`${r.cohort}-${r.day}-${i}`} className="flex items-center gap-3">
                <span className="w-28 shrink-0 truncate text-xs text-muted-foreground">
                  {r.cohort} · D{r.day}
                </span>
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#F05000] to-[#5000A0]"
                    style={{ width: `${Math.min(100, Math.max(2, r.pct))}%` }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right text-xs tabular-nums">
                  {r.pct.toFixed(1)}% · {r.retained.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
};