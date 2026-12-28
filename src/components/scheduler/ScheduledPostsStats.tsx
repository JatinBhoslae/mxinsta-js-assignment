import React from 'react';
import { Calendar, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { useScheduledPosts } from '@/hooks/useScheduledPosts';
import { Skeleton } from '@/components/ui/skeleton';
import { isToday } from 'date-fns';

export type ScheduledPostsTab = 'scheduled' | 'published' | 'cancelled';

interface ScheduledPostsStatsProps {
  onOpenCalendar?: (tab: ScheduledPostsTab) => void;
}

export const ScheduledPostsStats = ({ onOpenCalendar }: ScheduledPostsStatsProps) => {
  const { scheduledPosts, pendingPosts, isLoading } = useScheduledPosts();

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    );
  }

  const upcomingCount = pendingPosts.length;
  
  const publishedTodayCount = scheduledPosts?.filter(
    (post) => post.status === 'published' && isToday(new Date(post.updated_at))
  ).length || 0;
  
  const failedCount = scheduledPosts?.filter(
    (post) => post.status === 'failed'
  ).length || 0;

  const stats = [
    {
      icon: Clock,
      value: upcomingCount,
      label: 'Upcoming',
      iconColor: 'text-blue-500',
      tab: 'scheduled' as ScheduledPostsTab,
    },
    {
      icon: CheckCircle2,
      value: publishedTodayCount,
      label: 'Published Today',
      iconColor: 'text-green-500',
      tab: 'published' as ScheduledPostsTab,
    },
    {
      icon: AlertCircle,
      value: failedCount,
      label: 'Failed',
      iconColor: failedCount > 0 ? 'text-destructive' : 'text-muted-foreground',
      tab: 'cancelled' as ScheduledPostsTab,
    },
  ];

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
        <Calendar className="w-3 h-3" />
        Scheduled Posts
      </h4>
      <div className="grid grid-cols-3 gap-2">
        {stats.map((stat) => (
          <Card 
            key={stat.label} 
            className="bg-muted/50 cursor-pointer hover:bg-muted transition-colors"
            onClick={() => onOpenCalendar?.(stat.tab)}
          >
            <CardContent className="p-2 text-center">
              <stat.icon className={`w-4 h-4 mx-auto mb-1 ${stat.iconColor}`} />
              <p className="text-sm font-semibold">{stat.value}</p>
              <p className="text-[10px] text-muted-foreground leading-tight">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
