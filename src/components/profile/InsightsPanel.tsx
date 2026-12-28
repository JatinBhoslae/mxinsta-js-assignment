import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Users, Eye, Heart, Calendar, Zap } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { formatCount } from '@/lib/format';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PromotionsManager } from '@/components/promotions/PromotionsManager';
import { ScheduledPostsManager } from '@/components/scheduler/ScheduledPostsManager';
import { ScheduledPostsStats, ScheduledPostsTab } from '@/components/scheduler/ScheduledPostsStats';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

interface InsightsPanelProps {
  userId: string;
  postsCount: number;
  followersCount: number;
  accountType: 'personal' | 'creator' | 'business';
}

export const InsightsPanel: React.FC<InsightsPanelProps> = ({
  userId,
  postsCount,
  followersCount,
  accountType
}) => {
  const navigate = useNavigate();
  const [showPromotions, setShowPromotions] = useState(false);
  const [showScheduler, setShowScheduler] = useState(false);
  const [schedulerTab, setSchedulerTab] = useState<ScheduledPostsTab>('scheduled');

  const handleOpenCalendar = (tab: ScheduledPostsTab) => {
    setSchedulerTab(tab);
    setShowScheduler(true);
  };

  // Real account-level totals from the posts table (reach/views/likes/comments).
  const { data: totals } = useQuery({
    queryKey: ['profile-insights-totals', userId],
    queryFn: async () => {
      const { data, error } = await api
        .from('posts')
        .select('reach_count, views_count, likes_count, comments_count')
        .eq('user_id', userId);
      if (error) throw error;
      return (data || []).reduce(
        (acc, p) => ({
          reach: acc.reach + (p.reach_count || 0),
          views: acc.views + (p.views_count || 0),
          likes: acc.likes + (p.likes_count || 0),
          comments: acc.comments + (p.comments_count || 0),
        }),
        { reach: 0, views: 0, likes: 0, comments: 0 }
      );
    },
    enabled: accountType !== 'personal' && !!userId,
  });

  // Only show for creator and business accounts
  if (accountType === 'personal') return null;

  const reach = totals?.reach ?? 0;
  const views = totals?.views ?? 0;
  const engagements = (totals?.likes ?? 0) + (totals?.comments ?? 0);
  const engagementRate = reach > 0 ? ((engagements / reach) * 100) : 0;

  return (
    <div className="px-4 py-3 border-b border-border">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary" />
          Professional Dashboard
        </h3>
        <button
          onClick={() => navigate('/analytics')}
          className="text-xs text-primary font-medium"
        >
          See all
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <Card className="bg-card border border-border rounded-xl transition-all duration-200">
          <CardContent className="p-2 text-center">
            <Eye className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
            <p className="text-xl font-semibold">{formatCount(reach)}</p>
            <p className="text-xs text-muted-foreground">Reach</p>
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl transition-all duration-200">
          <CardContent className="p-2 text-center">
            <Eye className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
            <p className="text-xl font-semibold">{formatCount(views)}</p>
            <p className="text-xs text-muted-foreground">Views</p>
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl transition-all duration-200">
          <CardContent className="p-2 text-center">
            <Heart className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
            <p className="text-xl font-semibold">{formatCount(engagements)}</p>
            <p className="text-xs text-muted-foreground">Engagements</p>
          </CardContent>
        </Card>

        <Card className="bg-card border border-border rounded-xl transition-all duration-200">
          <CardContent className="p-2 text-center">
            <Users className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
            <p className="text-xl font-semibold">{formatCount(followersCount)}</p>
            <p className="text-xs text-muted-foreground">Followers</p>
          </CardContent>
        </Card>
      </div>

      {engagementRate > 0 && (
        <p className="text-[11px] text-muted-foreground mt-2 text-right">
          Engagement rate: {engagementRate.toFixed(1)}%
        </p>
      )}

      {accountType === 'business' && (
        <div className="mt-3">
          <ScheduledPostsStats onOpenCalendar={handleOpenCalendar} />
        </div>
      )}

      {accountType === 'business' && (
        <div className="mt-3 flex gap-2">
          <Sheet open={showScheduler} onOpenChange={(open) => {
            setShowScheduler(open);
            if (!open) setSchedulerTab('scheduled');
          }}>
            <SheetTrigger asChild>
              <Button variant="outline" className="flex-1 py-2 text-xs font-medium gap-1.5" size="sm">
                <Calendar className="w-3.5 h-3.5" />
                Content Calendar
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="h-[80vh] rounded-t-2xl">
              <SheetHeader className="pb-2">
                <SheetTitle className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary" />
                  Content Calendar
                </SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto h-full pb-8">
                <ScheduledPostsManager key={schedulerTab} defaultTab={schedulerTab} />
              </div>
            </SheetContent>
          </Sheet>
          <Sheet open={showPromotions} onOpenChange={setShowPromotions}>
            <SheetTrigger asChild>
              <Button className="flex-1 py-2 text-xs font-medium gap-1.5 active:scale-[0.97] transition-transform duration-150" size="sm">
                <Zap className="w-3.5 h-3.5" />
                Promotions
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="h-[80vh] rounded-t-2xl">
              <SheetHeader className="pb-2">
                <SheetTitle className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-primary" />
                  Ad Center
                </SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto h-full pb-8">
                <PromotionsManager />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}
    </div>
  );
};