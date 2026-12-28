import React from 'react';
import { useAdminPromotions, adminAction } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';

export const PromotionsPanel: React.FC = () => {
  const { data, isLoading } = useAdminPromotions();
  const qc = useQueryClient();
  const { toast } = useToast();

  const updateStatus = async (id: string, status: string) => {
    try {
      await adminAction({ action: 'set_promotion_status', id, status });
      qc.invalidateQueries({ queryKey: ['admin-promotions'] });
      toast({ title: `Promotion ${status}` });
    } catch (e: any) {
      toast({ title: 'Failed', description: e.message, variant: 'destructive' });
    }
  };

  if (isLoading) return <Skeleton className="h-32 rounded-lg" />;
  if (!data?.length) return <Card className="p-8 text-center text-muted-foreground">No promotions</Card>;

  return (
    <div className="space-y-2">
      {data.map((p: any) => (
        <Card key={p.id} className="p-3 flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm truncate">{p.name}</p>
            <p className="text-xs text-muted-foreground">
              Budget ${Number(p.budget).toFixed(2)} · Spent ${Number(p.spent).toFixed(2)} ·{' '}
              {p.impressions.toLocaleString()} impressions · {p.clicks.toLocaleString()} clicks
            </p>
          </div>
          <Badge variant="outline" className="capitalize">{p.status}</Badge>
          {p.status === 'active' && (
            <Button size="sm" variant="outline" onClick={() => updateStatus(p.id, 'paused')}>Pause</Button>
          )}
          {(p.status === 'paused' || p.status === 'draft') && (
            <Button size="sm" variant="outline" onClick={() => updateStatus(p.id, 'active')}>Activate</Button>
          )}
        </Card>
      ))}
    </div>
  );
};
