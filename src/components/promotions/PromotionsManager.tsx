import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Zap, 
  Pause, 
  Play, 
  Trash2, 
  TrendingUp,
  Eye,
  MousePointerClick,
  DollarSign,
  Calendar
} from 'lucide-react';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

interface Promotion {
  id: string;
  name: string;
  status: string;
  budget: number;
  spent: number;
  impressions: number;
  clicks: number;
  reach: number;
  start_date: string;
  end_date: string;
  post_id: string | null;
  reel_id: string | null;
}

export const PromotionsManager: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: promotions, isLoading } = useQuery({
    queryKey: ['promotions', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await api
        .from('promotions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Promotion[];
    },
    enabled: !!user?.id,
  });

  const updatePromotion = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await api
        .from('promotions')
        .update({ status })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast({ title: 'Promotion updated' });
    },
  });

  const deletePromotion = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api
        .from('promotions')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast({ title: 'Promotion deleted' });
    },
  });

  const formatCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'bg-green-500';
      case 'paused': return 'bg-yellow-500';
      case 'completed': return 'bg-muted';
      default: return 'bg-muted';
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        {[1, 2].map((i) => (
          <Card key={i} className="animate-pulse">
            <CardContent className="p-4 h-32 bg-muted" />
          </Card>
        ))}
      </div>
    );
  }

  if (!promotions?.length) {
    return (
      <div className="p-6 text-center">
        <Zap className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
        <h3 className="font-semibold mb-1">No Active Promotions</h3>
        <p className="text-sm text-muted-foreground">
          Boost your posts to reach more people and grow your audience.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <h3 className="font-semibold flex items-center gap-2">
        <Zap className="w-5 h-5 text-primary" />
        Your Promotions
      </h3>
      
      {promotions.map((promo) => (
        <Card key={promo.id} className="overflow-hidden">
          <CardContent className="p-4 space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <h4 className="font-semibold">{promo.name}</h4>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="secondary" className={`${getStatusColor(promo.status)} text-white text-xs`}>
                    {promo.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {format(new Date(promo.end_date), 'MMM d')}
                  </span>
                </div>
              </div>
              <div className="flex gap-1">
                {promo.status === 'active' ? (
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => updatePromotion.mutate({ id: promo.id, status: 'paused' })}
                  >
                    <Pause className="w-4 h-4" />
                  </Button>
                ) : promo.status === 'paused' && (
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => updatePromotion.mutate({ id: promo.id, status: 'active' })}
                  >
                    <Play className="w-4 h-4" />
                  </Button>
                )}
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={() => deletePromotion.mutate(promo.id)}
                >
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="bg-muted/50 rounded-lg p-2">
                <Eye className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
                <p className="text-sm font-semibold">{formatCount(promo.impressions)}</p>
                <p className="text-xs text-muted-foreground">Views</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-2">
                <TrendingUp className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
                <p className="text-sm font-semibold">{formatCount(promo.reach)}</p>
                <p className="text-xs text-muted-foreground">Reach</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-2">
                <MousePointerClick className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
                <p className="text-sm font-semibold">{formatCount(promo.clicks)}</p>
                <p className="text-xs text-muted-foreground">Clicks</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-2">
                <DollarSign className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
                <p className="text-sm font-semibold">${promo.spent}</p>
                <p className="text-xs text-muted-foreground">Spent</p>
              </div>
            </div>

            {/* Budget Progress */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Budget used</span>
                <span>${promo.spent} / ${promo.budget}</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div 
                  className="h-full bg-primary transition-all"
                  style={{ width: `${(promo.spent / promo.budget) * 100}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
