import React, { useState } from 'react';
import { BarChart3, Heart, MessageCircle, Bookmark, TrendingUp, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { formatCount } from '@/lib/format';

interface PostInsightsButtonProps {
  postId: string;
  likesCount: number;
  commentsCount: number;
  viewsCount?: number;
  reachCount?: number;
  onPromote?: () => void;
}

export const PostInsightsButton: React.FC<PostInsightsButtonProps> = ({
  postId,
  likesCount,
  commentsCount,
  viewsCount,
  reachCount,
  onPromote,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  // Real saves count from the saves table (opened lazily).
  const { data: savesCount = 0 } = useQuery({
    queryKey: ['post-saves-count', postId],
    queryFn: async () => {
      const { count } = await api
        .from('saves')
        .select('*', { count: 'exact', head: true })
        .eq('post_id', postId);
      return count || 0;
    },
    enabled: isOpen,
  });

  // Real columns when present; otherwise honestly omit (no fabricated views/reach).
  const hasViews = typeof viewsCount === 'number';
  const hasReach = typeof reachCount === 'number';

  const totalEngagements = likesCount + commentsCount + savesCount;
  const engagementRate = likesCount > 0
    ? (((commentsCount + savesCount) / likesCount) * 100).toFixed(1)
    : '0.0';

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-primary gap-1.5 px-2 h-8"
        >
          <BarChart3 className="w-4 h-4" />
          <span className="text-xs font-medium">View insights</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="h-[60vh] rounded-t-2xl">
        <SheetHeader className="pb-4">
          <SheetTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-primary" />
            Post Insights
          </SheetTitle>
        </SheetHeader>

        <div className="space-y-6">
          {/* Overview Stats — real counts only */}
          <div className="grid grid-cols-2 gap-4">
            {hasReach && (
              <div className="bg-muted/50 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-5 h-5 text-green-500" />
                  <span className="text-sm text-muted-foreground">Reach</span>
                </div>
                <p className="text-2xl font-bold">{formatCount(reachCount)}</p>
              </div>
            )}

            {hasViews && (
              <div className="bg-muted/50 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Eye className="w-5 h-5 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Views</span>
                </div>
                <p className="text-2xl font-bold">{formatCount(viewsCount)}</p>
              </div>
            )}

            <div className="bg-muted/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Heart className="w-5 h-5 text-like" />
                <span className="text-sm text-muted-foreground">Likes</span>
              </div>
              <p className="text-2xl font-bold">{formatCount(likesCount)}</p>
            </div>

            <div className="bg-muted/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <MessageCircle className="w-5 h-5 text-primary" />
                <span className="text-sm text-muted-foreground">Comments</span>
              </div>
              <p className="text-2xl font-bold">{formatCount(commentsCount)}</p>
            </div>

            <div className="bg-muted/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Bookmark className="w-5 h-5 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Saves</span>
              </div>
              <p className="text-2xl font-bold">{formatCount(savesCount)}</p>
            </div>

            <div className="bg-muted/50 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="w-5 h-5 text-green-500" />
                <span className="text-sm text-muted-foreground">Eng. Rate</span>
              </div>
              <p className="text-2xl font-bold">{engagementRate}%</p>
            </div>
          </div>

          {/* Engagement Section */}
          <div className="bg-muted/50 rounded-xl p-4">
            <h4 className="font-semibold mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-green-500" />
              Engagement
            </h4>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xl font-bold">{formatCount(likesCount)}</p>
                <p className="text-xs text-muted-foreground">Likes</p>
              </div>
              <div>
                <p className="text-xl font-bold">{formatCount(commentsCount)}</p>
                <p className="text-xs text-muted-foreground">Comments</p>
              </div>
              <div>
                <p className="text-xl font-bold">{formatCount(savesCount)}</p>
                <p className="text-xs text-muted-foreground">Saves</p>
              </div>
            </div>
            {totalEngagements > 0 && (
              <p className="text-xs text-muted-foreground mt-3 text-center">
                {formatCount(totalEngagements)} total engagements on this post
              </p>
            )}
          </div>

          {/* Promote Button */}
          {onPromote && (
            <Button
              onClick={() => {
                setIsOpen(false);
                onPromote();
              }}
              className="w-full"
              size="lg"
            >
              Boost this post
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};