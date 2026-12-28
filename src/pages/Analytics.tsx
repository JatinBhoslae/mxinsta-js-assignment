import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, TrendingUp, Users, Eye, Heart, MessageCircle, BarChart3, Video } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useAnalytics, AnalyticsRange } from '@/hooks/useAnalytics';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartConfig,
} from '@/components/ui/chart';
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import { PageHeader } from '@/components/layout/PageHeader';
import { formatCount } from '@/lib/format';

const followerChartConfig: ChartConfig = {
  followers: { label: 'Followers', color: 'hsl(var(--primary))' },
  gained: { label: 'Gained', color: 'hsl(142 76% 36%)' },
};

const engagementChartConfig: ChartConfig = {
  likes: { label: 'Likes', color: 'hsl(0 84% 60%)' },
  comments: { label: 'Comments', color: 'hsl(var(--primary))' },
  saves: { label: 'Saves', color: 'hsl(45 93% 47%)' },
};

const RANGE_OPTIONS: { value: AnalyticsRange; label: string }[] = [
  { value: 7, label: '7 days' },
  { value: 14, label: '14 days' },
  { value: 30, label: '30 days' },
];

const formatDate = (dateStr: string) => {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const Analytics = () => {
  const navigate = useNavigate();
  const { data: profile, isLoading: profileLoading } = useCurrentUserProfile();
  const [range, setRange] = useState<AnalyticsRange>(30);
  const { data: analytics, isLoading } = useAnalytics(range);

  if (!profileLoading && profile?.account_type === 'personal') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <BarChart3 className="w-16 h-16 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">Analytics Unavailable</h2>
        <p className="text-muted-foreground text-center mb-4">
          Switch to a Creator or Business account to access analytics.
        </p>
        <button onClick={() => navigate('/settings')} className="text-primary font-medium">
          Go to Settings
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader title="Insights" back />

      {/* Time Range Selector */}
      <div className="px-4 pt-2 pb-1">
        <div className="inline-flex items-center gap-1 bg-muted/50 rounded-lg p-1">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              onClick={() => setRange(option.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                range === option.value
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading || !analytics ? (
        <div className="min-h-[40vh] bg-background flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary"></div>
        </div>
      ) : (
        <>
          <AnalyticsContent
            analytics={analytics}
            range={range}
            formatNumber={formatCount}
            formatDate={formatDate}
            followerChartConfig={followerChartConfig}
            engagementChartConfig={engagementChartConfig}
          />
        </>
      )}
    </div>
  );
};

interface AnalyticsContentProps {
  analytics: NonNullable<ReturnType<typeof useAnalytics>['data']>;
  range: AnalyticsRange;
  formatNumber: (num: number) => string;
  formatDate: (dateStr: string) => string;
  followerChartConfig: ChartConfig;
  engagementChartConfig: ChartConfig;
}

const AnalyticsContent: React.FC<AnalyticsContentProps> = ({
  analytics,
  range,
  formatNumber,
  formatDate,
  followerChartConfig,
  engagementChartConfig,
}) => {
  const { totals, followerGrowth, engagement, topPosts, topReels } = analytics;

  // Build cumulative follower data
  let cumulative = Math.max(0, totals.followers - followerGrowth.reduce((a, d) => a + d.gained, 0));
  const followerData = followerGrowth.map(d => {
    cumulative += d.gained;
    return {
      date: formatDate(d.date),
      followers: cumulative,
      gained: d.gained,
    };
  });

  const engagementData = engagement.map(d => ({
    date: new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
    likes: d.likes,
    comments: d.comments,
    saves: d.saves,
  }));

  const periodLikes = engagementData.reduce((a, d) => a + d.likes, 0);
  const periodComments = engagementData.reduce((a, d) => a + d.comments, 0);
  const engagementRate = totals.followers > 0
    ? ((periodLikes + periodComments) / totals.followers * 100).toFixed(1)
    : '0.0';

  const rangeLabel = `last ${range} days`;

  return (
    <div className="p-4">
      {/* Overview Stats */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Users className="w-4 h-4" />
              <span className="text-xs">Followers</span>
            </div>
            <p className="text-2xl font-bold">{formatNumber(totals.followers)}</p>
            <p className="text-xs text-green-500 flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> +{followerGrowth.reduce((a, d) => a + d.gained, 0)} {rangeLabel}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Heart className="w-4 h-4" />
              <span className="text-xs">Total Likes</span>
            </div>
            <p className="text-2xl font-bold">{formatNumber(totals.totalLikes)}</p>
            <p className="text-xs text-muted-foreground">across all posts</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <MessageCircle className="w-4 h-4" />
              <span className="text-xs">Likes</span>
            </div>
            <p className="text-2xl font-bold">{formatNumber(periodLikes)}</p>
            <p className="text-xs text-muted-foreground">{rangeLabel}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <BarChart3 className="w-4 h-4" />
              <span className="text-xs">Engagement Rate</span>
            </div>
            <p className="text-2xl font-bold">{engagementRate}%</p>
            <p className="text-xs text-muted-foreground">{formatNumber(periodComments)} comments {rangeLabel}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="followers" className="w-full">
        <TabsList className="w-full grid grid-cols-3 mb-4">
          <TabsTrigger value="followers">Followers</TabsTrigger>
          <TabsTrigger value="engagement">Engagement</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
        </TabsList>

        {/* Followers Tab */}
        <TabsContent value="followers" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4" />
                Follower Growth ({range} days)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ChartContainer config={followerChartConfig} className="h-[250px] w-full">
                <AreaChart data={followerData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={formatNumber} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area type="monotone" dataKey="followers" stroke="hsl(var(--primary))" fill="hsl(var(--primary) / 0.2)" strokeWidth={2} />
                </AreaChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Daily New Followers</CardTitle>
            </CardHeader>
            <CardContent>
              <ChartContainer config={followerChartConfig} className="h-[200px] w-full">
                <BarChart data={followerData.slice(-7)}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="gained" fill="hsl(142 76% 36%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Engagement Tab */}
        <TabsContent value="engagement" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Heart className="w-4 h-4" />
                Engagement ({range} days)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ChartContainer config={engagementChartConfig} className="h-[250px] w-full">
                <LineChart data={engagementData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line type="monotone" dataKey="likes" stroke="hsl(0 84% 60%)" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="comments" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="saves" stroke="hsl(45 93% 47%)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Content Tab */}
        <TabsContent value="content" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Top Posts</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {topPosts.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No posts yet</p>
              ) : (
                topPosts.map((post, index) => (
                  <div key={post.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-muted-foreground w-5">#{index + 1}</span>
                      {post.image_url && (
                        <img src={post.image_url} alt="" className="w-10 h-10 rounded object-cover" />
                      )}
                      <div>
                        <p className="text-sm font-medium line-clamp-1 max-w-32">
                          {post.caption || 'No caption'}
                        </p>
                        <p className="text-xs text-muted-foreground">{formatNumber(post.likes_count)} likes</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Heart className="w-3 h-3" /> {formatNumber(post.likes_count)}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageCircle className="w-3 h-3" /> {post.comments_count}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Top Reels</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {topReels.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No reels yet</p>
              ) : (
                topReels.map((reel, index) => (
                  <div key={reel.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-muted-foreground w-5">#{index + 1}</span>
                      {reel.thumbnail_url && (
                        <img src={reel.thumbnail_url} alt="" className="w-10 h-10 rounded object-cover" />
                      )}
                      <div>
                        <p className="text-sm font-medium line-clamp-1 max-w-32">
                          {reel.caption || 'No caption'}
                        </p>
                        <p className="text-xs text-muted-foreground">{formatNumber(reel.views_count)} views</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Video className="w-3 h-3" /> {formatNumber(reel.views_count)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Heart className="w-3 h-3" /> {formatNumber(reel.likes_count)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Analytics;