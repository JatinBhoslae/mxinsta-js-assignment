import React, { useState } from 'react';
import { useAdminAuditLog } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDistanceToNow } from 'date-fns';
import { ScrollText } from 'lucide-react';

export const AuditPanel: React.FC = () => {
  const { data, isLoading } = useAdminAuditLog();
  const [q, setQ] = useState('');

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  const rows = (data ?? []).filter((r: any) =>
    !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter audit entries…" className="max-w-sm" />
      {rows.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">No audit entries</Card>
      ) : (
        rows.map((r: any, idx: number) => (
          <Card key={r.id} style={{ animationDelay: `${idx * 30}ms` }} className="p-3 flex items-start gap-3 animate-fade-in hover:shadow-md transition-shadow">
            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
              <ScrollText className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-medium capitalize">{String(r.action).replace(/_/g, ' ')}</p>
                <Badge variant="outline" className="capitalize text-[10px]">{r.target_type}</Badge>
                <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</span>
              </div>
              <p className="text-xs text-muted-foreground font-mono break-all mt-1">{r.target_id}</p>
              {r.metadata && (
                <pre className="text-[11px] text-muted-foreground mt-1 bg-muted/50 rounded p-2 overflow-x-auto">{JSON.stringify(r.metadata)}</pre>
              )}
            </div>
          </Card>
        ))
      )}
    </div>
  );
};
