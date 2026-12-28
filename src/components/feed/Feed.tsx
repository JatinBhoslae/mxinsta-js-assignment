import React, { useEffect, useRef, useCallback, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { PostCard } from './PostCard';
import { AdCard } from './AdCard';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useFollowingIds } from '@/hooks/useFollows';
import { ArrowUp, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import { signStorageUrls } from '@/lib/storageMedia';
import { cn } from '@/lib/utils';
import { PullToRefresh } from './PullToRefresh';

interface Post {
  id: string;
  user_id: string;
  caption: string | null;
  location: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  images: { id: string; image_url: string; position: number }[];
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
}

const POSTS_PER_PAGE = 10;

interface AdItem {
  promotionId: string;
  promotionName: string;
  ctaLabel?: string;
  ctaUrl?: string;
  post: Post;
}

/** Fetch active promotions (ads) to inject into the feed. */
async function fetchFeedAds(userId: string | undefined): Promise<AdItem[]> {
  // Get active promotions that haven't ended, with associated posts.
  // Note: `.not('post_id','is',null)` is NOT supported by the server's filter
  // parser (silently dropped), so post presence is filtered client-side below.
  const { data: promos, error } = await api
    .from('promotions')
    .select('id, user_id, name, post_id, reel_id, target_audience, end_date, status')
    .eq('status', 'active')
    .gte('end_date', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(10);

  if (error || !promos?.length) return [];

  // Don't show the user their own ads, and only promos tied to a post
  const filtered = promos.filter(
    (p: any) => p.post_id && (!userId || p.user_id !== userId),
  );
  if (!filtered.length) return [];

  // Fetch the associated posts
  const postIds = filtered.map((p: any) => p.post_id).filter(Boolean);
  if (!postIds.length) return [];

  const { data: posts, error: postsError } = await api
    .from('posts')
    .select('*')
    .in('id', postIds)
    .eq('status', 'published');

  if (postsError || !posts?.length) return [];

  // Fetch images
  const { data: images } = await api
    .from('post_images')
    .select('*')
    .in('post_id', posts.map((p: any) => p.id))
    .order('position', { ascending: true });

  // Fetch profiles
  const userIds = [...new Set(posts.map((p: any) => p.user_id))];
  const { data: profiles } = await api
    .from('profiles')
    .select('user_id, username, display_name, avatar_url, is_verified')
    .in('user_id', userIds);

  const signedImages = await signStorageUrls('post-images', images || [], 'image_url');

  return filtered
    .map((promo: any) => {
      const post = posts.find((p: any) => p.id === promo.post_id);
      if (!post) return null;
      const profile = profiles?.find((p: any) => p.user_id === post.user_id);
      const targetAudience = promo.target_audience as any;
      return {
        promotionId: promo.id,
        promotionName: promo.name || 'Sponsored',
        ctaLabel: targetAudience?.ctaLabel,
        ctaUrl: targetAudience?.ctaUrl,
        post: {
          ...post,
          images: signedImages.filter((img: any) => img.post_id === post.id) || [],
          profile: profile || {
            user_id: post.user_id,
            username: 'unknown',
            display_name: 'Unknown',
            avatar_url: null,
            is_verified: false,
          },
        } as Post,
      } as AdItem;
    })
    .filter(Boolean) as AdItem[];
}

export const Feed: React.FC = () => {
  const { user } = useAuth();
  const { data: followingIds = [], isLoading: followingLoading } = useFollowingIds();
  const followingKey = followingIds.join(',');
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [feedMode, setFeedMode] = useState<'following' | 'favorites'>('following');
  const isMobile = useIsMobile();

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 500);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fetchPosts = async ({ pageParam = 0 }: { pageParam?: number }) => {
    let allowedIds: string[] = [];

    if (feedMode === 'favorites' && user?.id) {
      // Fetch close friends list and filter to only their posts
      const { data: closeFriends, error: cfError } = await api
        .from('close_friends')
        .select('friend_id')
        .eq('user_id', user.id);
      if (cfError) throw cfError;
      allowedIds = (closeFriends || []).map((f: any) => f.friend_id);
      if (allowedIds.length === 0) return { posts: [], nextPage: undefined };
    } else {
      allowedIds = followingIds.length > 0 && user?.id ? [...followingIds, user.id] : [];
    }

    let query = api
      .from('posts')
      .select('*')
      .order('created_at', { ascending: false })
      .range(pageParam * POSTS_PER_PAGE, (pageParam + 1) * POSTS_PER_PAGE - 1);

    if (allowedIds.length > 0) {
      query = query.in('user_id', allowedIds);
    }

    const { data: postsData, error: postsError } = await query;
    if (postsError) throw postsError;
    if (!postsData?.length) return { posts: [], nextPage: undefined };

    // Get images for fetched posts
    const { data: images, error: imagesError } = await api
      .from('post_images')
      .select('*')
      .in('post_id', postsData.map(p => p.id))
      .order('position', { ascending: true });

    if (imagesError) throw imagesError;

    // Get profiles for post authors
    const userIds = [...new Set(postsData.map(p => p.user_id))];
    const { data: profiles, error: profilesError } = await api
      .from('profiles')
      .select('user_id, username, display_name, avatar_url, is_verified')
      .in('user_id', userIds);

    if (profilesError) throw profilesError;

    const signedImages = await signStorageUrls('post-images', images || [], 'image_url');

    const posts = postsData.map(post => ({
      ...post,
      images: signedImages.filter(img => img.post_id === post.id) || [],
      profile: profiles?.find(p => p.user_id === post.user_id) || {
        user_id: post.user_id,
        username: 'unknown',
        display_name: 'Unknown',
        avatar_url: null,
        is_verified: false
      }
    })) as Post[];

    return {
      posts,
      nextPage: postsData.length === POSTS_PER_PAGE ? pageParam + 1 : undefined
    };
  };

  const {
    data,
    isLoading,
    isError,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['feed-posts', user?.id, followingKey, feedMode],
    queryFn: fetchPosts,
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });

  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const [entry] = entries;
      if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
    },
    [hasNextPage, isFetchingNextPage, fetchNextPage]
  );

  useEffect(() => {
    const element = loadMoreRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(handleObserver, {
      threshold: 0.1,
      rootMargin: '100px',
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [handleObserver]);

  const allPosts = data?.pages.flatMap(page => page.posts) ?? [];
  const postsWithImages = allPosts.filter(p => p.images.length > 0);

  // Fetch ads once (not per-page — they stay relatively stable)
  const { data: adsData } = useInfiniteQuery({
    queryKey: ['feed-ads', user?.id],
    queryFn: () => fetchFeedAds(user?.id),
    getNextPageParam: () => undefined,
    initialPageParam: 0,
    staleTime: 60_000,
  });
  const feedAds: AdItem[] = (adsData as any)?.pages?.flatMap((p: any) => p) ?? [];

  // Interleave ads into the feed: show an ad every 3 posts (Instagram shows ~1 ad per 3-4 posts)
  const feedItems: Array<{ type: 'post'; post: Post; key: string } | { type: 'ad'; ad: AdItem; key: string }> = [];
  let adIndex = 0;
  postsWithImages.forEach((post, i) => {
    feedItems.push({ type: 'post', post, key: `post-${post.id}` });
    // Insert an ad after every 3rd post, if we have ads available
    if ((i + 1) % 3 === 0 && adIndex < feedAds.length) {
      feedItems.push({ type: 'ad', ad: feedAds[adIndex], key: `ad-${feedAds[adIndex].promotionId}` });
      adIndex++;
    }
  });

  if (isLoading) {
    return (
      <div className="pb-16">
        {/* Following vs Favorites feed toggle */}
        <FeedToggle feedMode={feedMode} setFeedMode={setFeedMode} />
        <div className="space-y-6 pt-2">
          {[1, 2, 3].map(i => (
            <div key={i} className="pb-4">
              {/* Header skeleton */}
              <div className="flex items-center gap-3 px-1 py-3">
                <div className="w-8 h-8 rounded-full skeleton-premium" />
                <div className="space-y-1.5">
                  <div className="h-3 w-24 rounded skeleton-premium" />
                  <div className="h-2.5 w-16 rounded skeleton-premium" />
                </div>
              </div>
              {/* Image area skeleton */}
              <div className="w-full aspect-square skeleton-premium rounded-sm" />
              {/* Action bar skeleton */}
              <div className="px-1 pt-3 space-y-2">
                <div className="h-3 w-32 rounded skeleton-premium" />
                <div className="h-3 w-48 rounded skeleton-premium" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError && postsWithImages.length === 0 && feedAds.length === 0) {
    return (
      <div className="pb-16">
        <FeedToggle feedMode={feedMode} setFeedMode={setFeedMode} />
        <div className="empty-state">
          <div className="empty-state-icon">
            <Camera className="w-8 h-8" />
          </div>
          <h3 className="empty-state-title">Couldn't load your feed</h3>
          <p className="empty-state-description">
            Something went wrong while fetching posts. Check your connection and try again.
          </p>
          <button
            onClick={() => refetch()}
            className="mt-4 btn-press bg-primary text-primary-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-primary/90 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (postsWithImages.length === 0 && feedAds.length === 0) {
    return (
      <div className="pb-16">
        {/* Following vs Favorites feed toggle */}
        <FeedToggle feedMode={feedMode} setFeedMode={setFeedMode} />
        <div className="empty-state">
          <div className="empty-state-icon">
            <Camera className="w-8 h-8" />
          </div>
          <h3 className="empty-state-title">Welcome to your feed</h3>
          <p className="empty-state-description">
            {feedMode === 'favorites'
              ? 'Add close friends to see their posts in your Favorites feed.'
              : 'When you follow people, their posts will show up here.'}
          </p>
        </div>
      </div>
    );
  }

  const content = (
    <div className="pb-16">
      {/* Following vs Favorites feed toggle */}
      <FeedToggle feedMode={feedMode} setFeedMode={setFeedMode} />
      <div>
        {feedItems.map((item, index) => (
          <div
            key={item.key}
            className="stagger-item"
            style={{ animationDelay: `${(index % POSTS_PER_PAGE) * 50}ms` }}
          >
            {item.type === 'post' ? (
              <PostCard post={item.post} />
            ) : (
              <AdCard
                promotionId={item.ad.promotionId}
                post={item.ad.post}
                promotionName={item.ad.promotionName}
                ctaLabel={item.ad.ctaLabel}
                ctaUrl={item.ad.ctaUrl}
              />
            )}
          </div>
        ))}

        {/* Infinite scroll trigger with skeleton loading */}
        <div ref={loadMoreRef}>
          {isFetchingNextPage && (
            <div className="space-y-6 pt-2">
              {[1, 2].map((i) => (
                <div key={i} className="pb-4">
                  <div className="flex items-center gap-3 px-1 py-3">
                    <div className="w-8 h-8 rounded-full skeleton-premium" />
                    <div className="space-y-1.5">
                      <div className="h-3 w-24 rounded skeleton-premium" />
                      <div className="h-2.5 w-16 rounded skeleton-premium" />
                    </div>
                  </div>
                  <div className="w-full aspect-square skeleton-premium rounded-sm" />
                  <div className="px-1 pt-3 space-y-2">
                    <div className="h-3 w-32 rounded skeleton-premium" />
                    <div className="h-3 w-48 rounded skeleton-premium" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {!hasNextPage && feedItems.length > 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">You're all caught up</p>
          )}
        </div>
      </div>

      {/* Scroll to top button */}
      <Button
        onClick={scrollToTop}
        size="icon"
        className={`fixed bottom-20 right-4 z-50 rounded-full shadow-lg transition-all duration-300 ${
          showScrollTop ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <ArrowUp className="h-5 w-5" />
      </Button>
    </div>
  );

  if (isMobile) {
    return <PullToRefresh onRefresh={() => refetch()}>{content}</PullToRefresh>;
  }
  return content;
};

/** Refined pill-style toggle for Following / Favorites feed modes. */
const FeedToggle: React.FC<{
  feedMode: 'following' | 'favorites';
  setFeedMode: (mode: 'following' | 'favorites') => void;
}> = ({ feedMode, setFeedMode }) => {
  return (
    <div className="flex items-center justify-center py-3">
      <div className="relative inline-flex items-center gap-1 rounded-full bg-secondary p-1">
        {(['following', 'favorites'] as const).map((mode) => {
          const active = feedMode === mode;
          return (
            <button
              key={mode}
              onClick={() => setFeedMode(mode)}
              className={cn(
                'relative rounded-full px-5 py-1.5 text-sm transition-all duration-200 btn-press',
                active
                  ? 'bg-card text-foreground font-semibold shadow-sm-premium'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {mode === 'following' ? 'Following' : 'Favorites'}
            </button>
          );
        })}
      </div>
    </div>
  );
};
