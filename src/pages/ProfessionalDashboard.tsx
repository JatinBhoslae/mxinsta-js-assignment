import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  BarChart3,
  Briefcase,
  Check,
  ChevronLeft,
  Copy,
  ExternalLink,
  Eye,
  Heart,
  Link2,
  Mail,
  MessageCircle,
  Pencil,
  Save,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useMyMediaKit, useUpdateMediaKit } from '@/hooks/useFeatures';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { cn } from '@/lib/utils';

const BRAND_GRADIENT =
  'linear-gradient(45deg, #F05000 0%, #F02828 33%, #F00050 66%, #5000A0 100%)';

const ACCOUNT_TYPE_META: Record<string, { label: string; className: string }> = {
  creator: {
    label: 'Creator',
    className: 'bg-[#F05000]/15 text-[#F05000] border-[#F05000]/30',
  },
  business: {
    label: 'Business',
    className: 'bg-[#5000A0]/20 text-[#c39bff] border-[#5000A0]/40',
  },
  personal: {
    label: 'Personal',
    className: 'bg-muted text-muted-foreground border-border',
  },
};

const formatNumber = (num: number) => {
  const value = Number(num) || 0;
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}K`;
  return value.toString();
};

const SectionHeading: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
}> = ({ icon: Icon, title, description }) => (
  <div className="flex items-start gap-3">
    <div
      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
      style={{ background: BRAND_GRADIENT }}
    >
      <Icon className="h-4 w-4" />
    </div>
    <div className="min-w-0">
      <h3 className="text-sm font-semibold leading-tight text-foreground">{title}</h3>
      {description && (
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
      )}
    </div>
  </div>
);

const InsightSkeleton = () => (
  <div className="grid grid-cols-2 gap-3">
    {[0, 1, 2, 3].map((i) => (
      <div
        key={i}
        className="rounded-2xl border border-border/60 bg-card/80 p-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
        <Skeleton className="mb-2 h-7 w-20" />
        <Skeleton className="h-3 w-24" />
      </div>
    ))}
  </div>
);

const MediaKitSkeleton = () => (
  <div className="rounded-2xl border border-border/60 bg-card/80 p-5 sm:p-6 space-y-5">
    <div className="flex items-center gap-3">
      <Skeleton className="h-12 w-12 rounded-full" />
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-7 w-24 rounded-full" />
      ))}
    </div>
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ))}
    </div>
  </div>
);

const ProfessionalDashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: profile } = useCurrentUserProfile();
  const {
    data: mediaKit,
    isLoading: mediaKitLoading,
    isError: mediaKitError,
    refetch: refetchMediaKit,
  } = useMyMediaKit();
  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useAnalytics();
  const updateMediaKit = useUpdateMediaKit();
  const { toast } = useToast();

  const [headline, setHeadline] = useState('');
  const [startingRate, setStartingRate] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [categoriesInput, setCategoriesInput] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync local editor state with the fetched media kit.
  useEffect(() => {
    if (!mediaKit) return;
    setHeadline(mediaKit.headline ?? '');
    setStartingRate(mediaKit.starting_rate != null ? String(mediaKit.starting_rate) : '');
    setContactEmail(mediaKit.contact_email ?? '');
    setCategoriesInput((mediaKit.categories ?? []).join(', '));
    setIsPublic(mediaKit.is_public);
  }, [mediaKit]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const shareLink = user?.id ? `${window.location.origin}/profile/${user.id}/media-kit` : '';

  const handleSave = async () => {
    const trimmedRate = startingRate.trim();
    const parsedRate = trimmedRate === '' ? null : Number(trimmedRate);
    if (parsedRate !== null && !Number.isFinite(parsedRate)) {
      toast({
        title: 'Invalid starting rate',
        description: 'Starting rate must be a number.',
        variant: 'destructive',
      });
      return;
    }

    try {
      await updateMediaKit.mutateAsync({
        headline: headline.trim() || null,
        starting_rate: parsedRate,
        contact_email: contactEmail.trim() || null,
        categories: categoriesInput
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        is_public: isPublic,
      });
      toast({
        title: 'Media kit updated',
        description: 'Your changes have been saved.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to update media kit.',
        variant: 'destructive',
      });
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      toast({
        title: 'Link copied',
        description: 'Media kit link copied to clipboard.',
      });
    } catch {
      toast({
        title: 'Error',
        description: 'Could not copy the link.',
        variant: 'destructive',
      });
    }
  };

  // ---- Insights summary (reuses useAnalytics, matching Analytics.tsx) ----
  const followers = Number(analytics?.totals.followers) || 0;
  const followersGained =
    analytics?.followerGrowth.reduce((a, d) => a + (Number(d.gained) || 0), 0) ?? 0;
  const weeklyLikes =
    analytics?.engagement.reduce((a, d) => a + (Number(d.likes) || 0), 0) ?? 0;
  const weeklyComments =
    analytics?.engagement.reduce((a, d) => a + (Number(d.comments) || 0), 0) ?? 0;
  const computedEngagement =
    followers > 0 ? ((weeklyLikes + weeklyComments) / followers) * 100 : 0;

  const insightTiles = useMemo(
    () => [
      {
        icon: Users,
        label: 'Followers',
        value: formatNumber(followers),
        trend: `+${formatNumber(followersGained)} this month`,
        trendClass: 'text-green-500',
        positive: true,
      },
      {
        icon: Eye,
        label: 'Avg Reach',
        value: mediaKit ? formatNumber(mediaKit.avg_reach) : '—',
        trend: 'per post',
        trendClass: 'text-muted-foreground',
        positive: false,
      },
      {
        icon: Heart,
        label: 'Avg Likes',
        value: mediaKit ? formatNumber(mediaKit.avg_likes) : '—',
        trend: 'per post',
        trendClass: 'text-muted-foreground',
        positive: false,
      },
      {
        icon: BarChart3,
        label: 'Engagement Rate',
        value: `${computedEngagement.toFixed(1)}%`,
        trend: `${formatNumber(weeklyComments)} comments this week`,
        trendClass: 'text-muted-foreground',
        positive: false,
      },
    ],
    [followers, followersGained, mediaKit, computedEngagement, weeklyComments],
  );

  const statChips = mediaKit
    ? [
        { icon: Heart, label: 'Avg likes', value: formatNumber(mediaKit.avg_likes) },
        { icon: MessageCircle, label: 'Avg comments', value: formatNumber(mediaKit.avg_comments) },
        { icon: Eye, label: 'Avg reach', value: formatNumber(mediaKit.avg_reach) },
        {
          icon: TrendingUp,
          label: 'Engagement',
          value: `${(Number(mediaKit.engagement_rate) || 0).toFixed(1)}%`,
        },
      ]
    : [];

  const displayName = profile?.display_name || profile?.username || 'Your brand';
  const username = profile?.username;
  const avatarSrc =
    profile?.avatar_url ||
    `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile?.username || user?.email || 'user'}`;
  const accountType = profile?.account_type || 'creator';
  const accountTypeMeta = ACCOUNT_TYPE_META[accountType] ?? ACCOUNT_TYPE_META.creator;
  const categoryTags = categoriesInput
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  const initialLoading = mediaKitLoading && analyticsLoading;

  if (analyticsError && mediaKitError && !initialLoading) {
    return (
      <div className="min-h-screen bg-background pb-20">
        <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur">
          <div className="flex min-h-[53px] items-center gap-3 px-4 py-2.5">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="-ml-1 rounded-lg p-1 btn-press"
              aria-label="Back"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <h1 className="text-lg font-semibold leading-tight">Professional dashboard</h1>
          </div>
        </header>
        <div className="mx-auto flex max-w-3xl flex-col items-center justify-center px-4 py-20 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <BarChart3 className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="mb-1 text-lg font-semibold">Couldn't load dashboard</p>
          <p className="mb-5 max-w-sm text-sm text-muted-foreground">
            Check your connection and try again.
          </p>
          <Button
            className="btn-gradient text-white"
            onClick={() => {
              refetchAnalytics();
              refetchMediaKit();
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex min-h-[53px] max-w-4xl items-center gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="-ml-1 rounded-lg p-1 btn-press"
            aria-label="Back"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold leading-tight">Professional dashboard</h1>
            <p className="truncate text-xs text-muted-foreground">
              Insights &amp; media kit for brand partnerships
            </p>
          </div>
          <div
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold tracking-tight text-white sm:flex"
            style={{ background: BRAND_GRADIENT }}
            aria-hidden="true"
          >
            MX
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-5 sm:px-6">
        {initialLoading ? (
          <>
            {/* Hero skeleton */}
            <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/80">
              <div className="h-1 w-full" style={{ background: BRAND_GRADIENT }} />
              <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-16 w-16 rounded-full" />
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Skeleton className="h-9 w-36 rounded-lg" />
                  <Skeleton className="h-9 w-32 rounded-lg" />
                </div>
              </div>
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-24" />
              <InsightSkeleton />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-32" />
              <MediaKitSkeleton />
            </div>
          </>
        ) : (
          <>
            {/* ============================== HERO ============================== */}
            <section className="overflow-hidden rounded-2xl border border-border/60 bg-card/80 shadow-sm-premium">
              <div className="h-1 w-full" style={{ background: BRAND_GRADIENT }} />
              <div className="relative">
                {/* Subtle brand glow in the corner */}
                <div
                  className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full opacity-20 blur-3xl"
                  style={{ background: BRAND_GRADIENT }}
                  aria-hidden="true"
                />
                <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="shrink-0 rounded-full story-ring-gradient">
                      <div className="rounded-full bg-background p-[2px]">
                        <Avatar
                          src={avatarSrc}
                          alt={displayName}
                          size="lg"
                          className="shrink-0"
                        />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-xl font-bold leading-tight tracking-tight">
                          {displayName}
                        </h2>
                        {profile?.is_verified && (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-[#5000A0]" />
                        )}
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {username ? `@${username}` : 'Creator'}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                            accountTypeMeta.className,
                          )}
                        >
                          <Sparkles className="h-3 w-3" />
                          {accountTypeMeta.label}
                        </span>
                        {isPublic ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-green-500/30 bg-green-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-green-500">
                            <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                            Media kit live
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                            Media kit private
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="button"
                      className="btn-gradient w-full text-white sm:w-auto"
                      onClick={() => {
                        document
                          .getElementById('media-kit-editor')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        document.getElementById('mk-headline')?.focus({ preventScroll: true });
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                      Edit media kit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full border-border bg-background/60 sm:w-auto"
                      disabled={!shareLink}
                      onClick={() => navigate(`/profile/${user?.id}/media-kit`)}
                    >
                      <ExternalLink className="h-4 w-4" />
                      View public media kit
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {/* ============================ INSIGHTS ============================ */}
            <section aria-labelledby="insights-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2
                    id="insights-heading"
                    className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    Insights
                  </h2>
                  <p className="text-xs text-muted-foreground/80">
                    Your performance at a glance
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/analytics')}
                  className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground btn-press"
                >
                  Full analytics
                  <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
                </button>
              </div>

              {analyticsError && (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-center">
                  <p className="text-sm font-semibold">Couldn't load insights</p>
                  <p className="text-xs text-muted-foreground">
                    Check your connection and try again.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => refetchAnalytics()}
                  >
                    Try again
                  </Button>
                </div>
              )}

              {analyticsLoading ? (
                <InsightSkeleton />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {insightTiles.map((tile, index) => (
                    <div
                      key={tile.label}
                      className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 p-4 shadow-sm-premium transition-all duration-200 hover:border-border hover:shadow-md-premium animate-stagger"
                      style={{ animationDelay: `${index * 60}ms` }}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm"
                          style={{ background: BRAND_GRADIENT }}
                        >
                          <tile.icon className="h-4 w-4" />
                        </div>
                        <span
                          className={cn(
                            'inline-flex max-w-[60%] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold',
                            tile.positive
                              ? 'bg-green-500/10 text-green-500'
                              : 'bg-muted text-muted-foreground',
                          )}
                          title={tile.trend}
                        >
                          {tile.positive && <TrendingUp className="h-3 w-3 shrink-0" />}
                          <span className="truncate">{tile.trend}</span>
                        </span>
                      </div>
                      <p className="text-2xl font-bold tracking-tight tabular-nums">
                        {tile.value}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{tile.label}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ============================ MEDIA KIT =========================== */}
            <section
              id="media-kit-editor"
              aria-labelledby="media-kit-heading"
              className="scroll-mt-20 space-y-3"
            >
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2
                    id="media-kit-heading"
                    className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    Media kit
                  </h2>
                  <p className="text-xs text-muted-foreground/80">
                    What brands see when they open your public kit
                  </p>
                </div>
                {mediaKit?.is_public && (
                  <span className="hidden items-center gap-1 text-xs font-medium text-green-500 sm:inline-flex">
                    <Check className="h-3.5 w-3.5" />
                    Published
                  </span>
                )}
              </div>

              {mediaKitError && (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-center">
                  <p className="text-sm font-semibold">Couldn't load media kit</p>
                  <p className="text-xs text-muted-foreground">
                    Check your connection and try again.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => refetchMediaKit()}>
                    Try again
                  </Button>
                </div>
              )}

              {mediaKitLoading ? (
                <MediaKitSkeleton />
              ) : (
                <div className="rounded-2xl border border-border/60 bg-card/80 shadow-sm-premium">
                  {/* Identity summary */}
                  <div className="border-b border-border/60 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          src={avatarSrc}
                          alt={displayName}
                          size="md"
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{displayName}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {username ? `@${username}` : 'Creator'}
                            {profile?.creator_category || profile?.business_category
                              ? ` · ${profile.creator_category || profile.business_category}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {/* Read-only computed stats as pill chips */}
                      {statChips.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {statChips.map((chip) => (
                            <div
                              key={chip.label}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/50 px-3 py-1.5 text-xs"
                            >
                              <chip.icon className="h-3.5 w-3.5 text-[#F05000]" />
                              <span className="font-semibold tabular-nums text-foreground">
                                {chip.value}
                              </span>
                              <span className="text-muted-foreground">{chip.label}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-border/60">
                    {/* ---------------- About ---------------- */}
                    <div className="space-y-4 p-5 sm:p-6">
                      <SectionHeading
                        icon={Briefcase}
                        title="About"
                        description="A short positioning line that headlines your kit."
                      />
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="mk-headline" className="text-xs font-medium">
                            Headline
                          </Label>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {headline.length}/120
                          </span>
                        </div>
                        <Input
                          id="mk-headline"
                          value={headline}
                          onChange={(e) => setHeadline(e.target.value)}
                          placeholder="e.g. Travel & lifestyle creator"
                          maxLength={120}
                          className="h-10 rounded-xl"
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Keep it short and specific — it appears at the top of your public kit.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="mk-categories" className="text-xs font-medium">
                          Categories
                        </Label>
                        <div className="relative">
                          <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="mk-categories"
                            value={categoriesInput}
                            onChange={(e) => setCategoriesInput(e.target.value)}
                            placeholder="e.g. Travel, Fitness, Food"
                            className="h-10 rounded-xl pl-9"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Separate categories with commas. {categoryTags.length > 0
                            ? `${categoryTags.length} added.`
                            : 'Brands use these to find you.'}
                        </p>
                        {categoryTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {categoryTags.map((tag, i) => (
                              <span
                                key={`${tag}-${i}`}
                                className="rounded-full border border-border/60 bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ---------------- Rates ---------------- */}
                    <div className="space-y-4 p-5 sm:p-6">
                      <SectionHeading
                        icon={TrendingUp}
                        title="Rates"
                        description="Your starting price per sponsored post."
                      />
                      <div className="space-y-2">
                        <Label htmlFor="mk-rate" className="text-xs font-medium">
                          Starting rate (per post)
                        </Label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                            $
                          </span>
                          <Input
                            id="mk-rate"
                            type="number"
                            min={0}
                            inputMode="decimal"
                            value={startingRate}
                            onChange={(e) => setStartingRate(e.target.value)}
                            placeholder="e.g. 250"
                            className="h-10 rounded-xl pl-7"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Leave blank to show "Rate on request" on your public kit.
                        </p>
                      </div>
                    </div>

                    {/* ---------------- Contact ---------------- */}
                    <div className="space-y-4 p-5 sm:p-6">
                      <SectionHeading
                        icon={Mail}
                        title="Contact"
                        description="Where brands should reach out for collaborations."
                      />
                      <div className="space-y-2">
                        <Label htmlFor="mk-email" className="text-xs font-medium">
                          Contact email
                        </Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="mk-email"
                            type="email"
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="business@example.com"
                            className="h-10 rounded-xl pl-9"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Shown on your public media kit for partnership inquiries.
                        </p>
                      </div>
                    </div>

                    {/* ---------------- Visibility & link ---------------- */}
                    <div className="space-y-4 p-5 sm:p-6">
                      <SectionHeading
                        icon={Link2}
                        title="Visibility & link"
                        description="Control whether your kit is public and share it."
                      />

                      {/* Publish toggle row */}
                      <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/30 p-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">Publish media kit publicly</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {isPublic
                              ? 'Anyone with the link can view your kit.'
                              : 'Only you can see your kit until you publish.'}
                          </p>
                        </div>
                        <Switch
                          checked={isPublic}
                          onCheckedChange={setIsPublic}
                          aria-label="Publish media kit publicly"
                        />
                      </div>

                      {/* Shareable link */}
                      {shareLink && (
                        <div className="space-y-2">
                          <Label htmlFor="mk-link" className="text-xs font-medium">
                            Shareable link
                          </Label>
                          <div className="flex items-center gap-2">
                            <div className="relative min-w-0 flex-1">
                              <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                id="mk-link"
                                readOnly
                                value={shareLink}
                                className="h-10 truncate rounded-xl pl-9 pr-3 text-xs"
                              />
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              className={cn(
                                'h-10 shrink-0 rounded-xl px-3 transition-colors',
                                copied && 'border-green-500/40 text-green-500',
                              )}
                              onClick={handleCopyLink}
                              aria-label="Copy media kit link"
                            >
                              {copied ? (
                                <>
                                  <Check className="h-4 w-4" />
                                  <span className="hidden sm:inline">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-4 w-4" />
                                  <span className="hidden sm:inline">Copy</span>
                                </>
                              )}
                            </Button>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {copied
                              ? 'Link copied to clipboard.'
                              : 'Share this link with brands or paste it in your bio.'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions — sticky on mobile so Save is always reachable */}
                  <div className="sticky bottom-12 z-10 rounded-b-2xl border-t border-border/60 bg-background/95 p-4 backdrop-blur sm:bottom-0 sm:p-5">
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full border-border sm:w-auto"
                        disabled={!shareLink}
                        onClick={() => navigate(`/profile/${user?.id}/media-kit`)}
                      >
                        <ExternalLink className="h-4 w-4" />
                        Preview public kit
                      </Button>
                      <Button
                        type="button"
                        className="btn-gradient w-full text-white sm:min-w-[160px] sm:w-auto"
                        onClick={handleSave}
                        disabled={updateMediaKit.isPending}
                      >
                        <Save className="h-4 w-4" />
                        {updateMediaKit.isPending ? 'Saving...' : 'Save changes'}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export default ProfessionalDashboard;
