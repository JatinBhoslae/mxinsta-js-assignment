import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminStats, useAdminInsights } from '@/hooks/useAdmin';
import { useNavigate } from 'react-router-dom';
import {
  Users, FileText, Film, BookImage, ShoppingBag, AlertTriangle, ShieldOff, Megaphone,
  Heart, MessageCircle, UserPlus, Send, Radio, Gift, BadgeCheck, Lock, Bookmark,
  CalendarClock, MousePointerClick, Bell, Store, RefreshCw, Activity, Sparkles,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, RadialBarChart, RadialBar, Legend,
} from 'recharts';
import { StatCard, SectionCard, ProgressRow, LiveDot, CountUp } from './AdminWidgets';
import { formatDistanceToNow } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';

const PIE_COLORS = ['hsl(var(--primary))', 'hsl(160 84% 39%)', 'hsl(38 92% 50%)', 'hsl(var(--destructive))', 'hsl(var(--muted-foreground))'];

export const OverviewPanel: React.FC = () => {
  const { data, isLoading } = useAdminStats();
  const { data: ins, isLoading: insLoading } = useAdminInsights();
  const navigate = useNavigate();
  const qc = useQueryClient();

  if (isLoading || insLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
        </div>
        <Skeleton className="h-72 rounded-lg" />
      </div>
    );
  }

  const c = data?.counts ?? ({} as Record<string, number>);
  const i = ins?.counts ?? ({} as Record<string, number>);
  const trend = data?.trend ?? [];
  const signupSeries = trend.map((t) => t.signups);
  const postSeries = trend.map((t) => t.posts);
  const reportSeries = trend.map((t) => t.reports);

  const totalContent = (c.posts ?? 0) + (i.reels ?? 0) + (c.stories ?? 0);
  const engagement = (i.likes ?? 0) + (i.comments ?? 0) + (i.saves ?? 0);
  const engagementRate = totalContent ? engagement / totalContent : 0;

  const accountMix = [
    { name: 'Personal', value: Math.max(0, (c.profiles ?? 0) - (i.creators ?? 0) - (i.businesses ?? 0)) },
    { name: 'Creator', value: i.creators ?? 0 },
    { name: 'Business', value: i.businesses ?? 0 },
  ];

  const contentMix = [
    { name: 'Posts', value: c.posts ?? 0 },
    { name: 'Reels', value: i.reels ?? 0 },
    { name: 'Stories', value: c.stories ?? 0 },
  ];

  const health = [
    { name: 'Reports resolved', value: (i.pendingReports ?? 0) + (i.resolvedReports ?? 0) > 0 ? Math.round(((i.resolvedReports ?? 0) / ((i.pendingReports ?? 0) + (i.resolvedReports ?? 0))) * 100) : 100, fill: 'hsl(160 84% 39%)' },
    { name: 'Verified users', value: c.profiles ? Math.round(((i.verified ?? 0) / c.profiles) * 100) : 0, fill: 'hsl(var(--primary))' },
    { name: 'Products live', value: c.products ? Math.round(((i.availableProducts ?? 0) / c.products) * 100) : 0, fill: 'hsl(38 92% 50%)' },
  ];

  return (
    <div className="space-y-6">
      {/* Hero strip */}
      <Card className="p-5 relative overflow-hidden animate-fade-in">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-transparent to-primary/5 pointer-events-none" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <LiveDot /> Live platform snapshot
            </div>
            <h2 className="text-3xl font-semibold">
              <CountUp value={c.profiles ?? 0} /> <span className="text-base font-normal text-muted-foreground">members</span>
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              <CountUp value={totalContent} /> pieces of content · <CountUp value={engagement} /> engagements ·{' '}
              <CountUp value={engagementRate} decimals={1} /> avg per item
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => qc.invalidateQueries()}>
              <RefreshCw className="w-4 h-4 mr-2" /> Refresh
            </Button>
            <Button size="sm" onClick={() => navigate('/admin?tab=reports')}>
              <AlertTriangle className="w-4 h-4 mr-2" /> {i.pendingReports ?? 0} pending reports
            </Button>
          </div>
        </div>
      </Card>

      {/* KPI grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <StatCard index={0} label="Users" value={c.profiles ?? 0} icon={Users} tone="primary" delta={ins?.deltas.users} series={signupSeries} onClick={() => navigate('/admin?tab=users')} />
        <StatCard index={1} label="Posts" value={c.posts ?? 0} icon={FileText} delta={ins?.deltas.posts} series={postSeries} onClick={() => navigate('/admin?tab=content')} />
        <StatCard index={2} label="Reels" value={i.reels ?? 0} icon={Film} />
        <StatCard index={3} label="Stories" value={c.stories ?? 0} icon={BookImage} />
        <StatCard index={4} label="Likes" value={i.likes ?? 0} icon={Heart} tone="danger" />
        <StatCard index={5} label="Comments" value={i.comments ?? 0} icon={MessageCircle} />
        <StatCard index={6} label="Follows" value={i.follows ?? 0} icon={UserPlus} tone="success" />
        <StatCard index={7} label="Saves" value={i.saves ?? 0} icon={Bookmark} />
        <StatCard index={8} label="Messages" value={i.messages ?? 0} icon={Send} />
        <StatCard index={9} label="Notifications" value={i.notifications ?? 0} icon={Bell} />
        <StatCard index={10} label="Live now" value={i.liveNow ?? 0} icon={Radio} tone="danger" />
        <StatCard index={11} label="Total streams" value={i.liveStreams ?? 0} icon={Activity} />
        <StatCard index={12} label="Orders" value={c.orders ?? 0} icon={ShoppingBag} onClick={() => navigate('/admin?tab=commerce')} />
        <StatCard index={13} label="Products live" value={i.availableProducts ?? 0} icon={Store} />
        <StatCard index={14} label="Promotions" value={c.promotions ?? 0} icon={Megaphone} onClick={() => navigate('/admin?tab=promotions')} />
        <StatCard index={15} label="Ad events" value={i.adEvents ?? 0} icon={MousePointerClick} />
        <StatCard index={16} label="Gifts sent" value={i.gifts ?? 0} icon={Gift} tone="warning" />
        <StatCard index={17} label="Active subs" value={i.subscriptions ?? 0} icon={BadgeCheck} tone="primary" onClick={() => navigate('/admin?tab=revenue')} />
        <StatCard index={18} label="Verified" value={i.verified ?? 0} icon={BadgeCheck} />
        <StatCard index={19} label="Private accts" value={i.privateAccounts ?? 0} icon={Lock} />
        <StatCard index={20} label="Scheduled" value={i.scheduled ?? 0} icon={CalendarClock} tone="warning" />
        <StatCard index={21} label="New (24h)" value={i.newUsers24h ?? 0} icon={Sparkles} tone="success" />
        <StatCard index={22} label="Pending reports" value={i.pendingReports ?? 0} icon={AlertTriangle} tone="danger" series={reportSeries} onClick={() => navigate('/admin?tab=reports')} />
        <StatCard index={23} label="Suspended" value={c.suspended ?? 0} icon={ShieldOff} onClick={() => navigate('/admin?tab=users')} />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-3 gap-4">
        <SectionCard index={0} title="Activity — last 30 days" subtitle="Signups, posts and reports" className="lg:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="gSign" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gPost" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(160 84% 39%)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="hsl(160 84% 39%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                <Tooltip contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                <Area type="monotone" dataKey="signups" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#gSign)" animationDuration={900} />
                <Area type="monotone" dataKey="posts" stroke="hsl(160 84% 39%)" strokeWidth={2} fill="url(#gPost)" animationDuration={1100} />
                <Area type="monotone" dataKey="reports" stroke="hsl(var(--destructive))" strokeWidth={2} fill="transparent" animationDuration={1300} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard index={1} title="Account mix" subtitle="Personal vs professional">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={accountMix} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={3} animationDuration={900}>
                  {accountMix.map((_, idx) => <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard index={2} title="Content breakdown">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={contentMix}>
                <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} fill="hsl(var(--primary))" animationDuration={900} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard index={3} title="Platform health" subtitle="Key ratios">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart innerRadius="35%" outerRadius="100%" data={health} startAngle={90} endAngle={-270}>
                <RadialBar background dataKey="value" cornerRadius={8} animationDuration={1000} />
                <Tooltip contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
              </RadialBarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 mt-2">
            {health.map((h) => (
              <div key={h.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full" style={{ background: h.fill }} /> {h.name}
                </span>
                <span className="font-medium tabular-nums">{h.value}%</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard index={4} title="Engagement split" subtitle="Share of total interactions">
          <div className="space-y-3">
            <ProgressRow index={0} label="Likes" value={i.likes ?? 0} total={engagement} tone="bg-destructive" />
            <ProgressRow index={1} label="Comments" value={i.comments ?? 0} total={engagement} tone="bg-primary" />
            <ProgressRow index={2} label="Saves" value={i.saves ?? 0} total={engagement} tone="bg-emerald-500" />
            <ProgressRow index={3} label="Follows" value={i.follows ?? 0} total={engagement + (i.follows ?? 0)} tone="bg-amber-500" />
          </div>
        </SectionCard>
      </div>

      {/* Lists */}
      <div className="grid lg:grid-cols-3 gap-4">
        <SectionCard index={0} title="Top creators" subtitle="By followers" right={<Button size="sm" variant="ghost" onClick={() => navigate('/admin?tab=users')}>All</Button>}>
          <div className="space-y-2">
            {ins?.topCreators.map((p: any, idx: number) => (
              <button
                key={p.user_id}
                onClick={() => navigate(`/profile/${p.user_id}`)}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors animate-fade-in text-left"
              >
                <span className="w-5 text-xs text-muted-foreground tabular-nums">{idx + 1}</span>
                <img src={p.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.username}`} alt={p.username} className="w-8 h-8 rounded-full object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate flex items-center gap-1">
                    {p.username} {p.is_verified && <BadgeCheck className="w-3.5 h-3.5 text-primary" />}
                  </p>
                  <p className="text-xs text-muted-foreground">{(p.followers_count ?? 0).toLocaleString()} followers · {p.posts_count ?? 0} posts</p>
                </div>
              </button>
            ))}
          </div>
        </SectionCard>

        <SectionCard index={1} title="Newest members" subtitle="Latest signups">
          <div className="space-y-2">
            {ins?.newest.map((p: any, idx: number) => (
              <div key={p.user_id} style={{ animationDelay: `${idx * 40}ms` }} className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent transition-colors animate-fade-in">
                <img src={p.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.username}`} alt={p.username} className="w-8 h-8 rounded-full object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{p.username}</p>
                  <p className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(p.created_at), { addSuffix: true })}</p>
                </div>
                <Badge variant="outline" className="capitalize text-[10px]">{p.account_type ?? 'personal'}</Badge>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard index={2} title="Recent admin actions" subtitle="Audit trail" right={<Button size="sm" variant="ghost" onClick={() => navigate('/admin?tab=audit')}>All</Button>}>
          {ins?.recentAudit.length ? (
            <div className="space-y-2">
              {ins.recentAudit.map((a: any, idx: number) => (
                <div key={a.id} style={{ animationDelay: `${idx * 40}ms` }} className="text-xs p-2 rounded-lg bg-muted/50 animate-fade-in">
                  <p className="font-medium capitalize">{String(a.action).replace(/_/g, ' ')}</p>
                  <p className="text-muted-foreground">{a.target_type} · {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No admin actions logged yet.</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
};
