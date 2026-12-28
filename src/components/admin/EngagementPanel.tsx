import React from 'react';
import { Heart, MessageCircle, UserPlus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminEngagement } from '@/hooks/useAdmin';

const Stat: React.FC<{ label: string; value: number; icon: React.ElementType; index?: number }> = ({
  label, value, icon: Icon, index = 0,
}) => (
  <Card className="hover-scale animate-fade-in" style={{ animationDelay: `${index * 40}ms` }}>
    <CardContent className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{label}</p>
        <Icon className="w-4 h-4 text-primary" />
      </div>
      <p className="text-2xl font-semibold mt-1">{value.toLocaleString()}</p>
    </CardContent>
  </Card>
);

/**
 * Renders the real `engagement` dataset:
 * `{ total_likes, total_comments, total_follows }` (server/src/routes/admin.ts).
 * The previous version read counts.tags/mentions/reposts, a `series` chart and
 * `languages`/`topFavorited` lists the server never sends — all of which
 * rendered as zeros/empty forever.
 */
export const EngagementPanel: React.FC = () => {
  const { data, isLoading } = useAdminEngagement();

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat index={0} label="Total likes" value={Number(data?.total_likes ?? 0)} icon={Heart} />
        <Stat index={1} label="Total comments" value={Number(data?.total_comments ?? 0)} icon={MessageCircle} />
        <Stat index={2} label="Total follows" value={Number(data?.total_follows ?? 0)} icon={UserPlus} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">How engagement is measured</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          {isLoading ? (
            <p>Loading…</p>
          ) : (
            <>
              <p>Likes and comments count across posts and reels; follows count accepted follow relationships.</p>
              <p>Per-tag, per-language and per-creator breakdowns are not part of this dataset yet.</p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};