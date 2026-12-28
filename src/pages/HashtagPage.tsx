import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Hash } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useHashtagPage, useToggleHashtagFollow } from '@/hooks/useHashtags';
import { HeartIcon, CommentIcon } from '@/components/icons/InstagramIcons';

const HashtagPage = () => {
  const params = useParams<{ tag?: string; hashtag?: string }>();
  const rawTag = params.tag || params.hashtag || '';
  let tag = rawTag.replace(/^#/, '');
  try {
    tag = decodeURIComponent(rawTag).replace(/^#/, '');
  } catch {
    tag = rawTag.replace(/^#/, '');
  }
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useHashtagPage(tag || '');
  const { follow, unfollow, isPending } = useToggleHashtagFollow();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background pb-16">
        <div className="sticky top-0 bg-background z-40 px-4 py-3 border-b border-border flex items-center gap-3">
          <button onClick={() => navigate(-1)}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-2">
            <Hash className="w-5 h-5" />
            <Skeleton className="h-5 w-32" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-0.5 mt-2">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background pb-16">
        <div className="sticky top-0 bg-background z-40 px-4 py-3 border-b border-border flex items-center gap-3">
          <button onClick={() => navigate(-1)}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <span className="font-semibold">#{tag}</span>
        </div>
        <div className="flex flex-col items-center justify-center py-16">
          <Hash className="w-16 h-16 text-muted-foreground mb-3" />
          <p className="text-lg font-semibold mb-1">Couldn't load #{tag}</p>
          <p className="text-sm text-muted-foreground mb-4">Check your connection and try again.</p>
          <Button size="sm" onClick={() => refetch()}>Try again</Button>
        </div>
      </div>
    );
  }

  if (!data?.hashtag) {
    return (
      <div className="min-h-screen bg-background pb-16">
        <div className="sticky top-0 bg-background z-40 px-4 py-3 border-b border-border flex items-center gap-3">
          <button onClick={() => navigate(-1)}>
            <ArrowLeft className="w-6 h-6" />
          </button>
          <span className="font-semibold">#{tag}</span>
        </div>
        <div className="flex flex-col items-center justify-center py-16">
          <Hash className="w-16 h-16 text-muted-foreground mb-3" />
          <p className="text-lg font-semibold mb-1">No posts for #{tag}</p>
          <p className="text-sm text-muted-foreground">Be the first to use this hashtag!</p>
        </div>
      </div>
    );
  }

  const hashtag = data.hashtag;
  const posts = data.posts ?? [];
  const isFollowing = data.isFollowing;
  const postsCount = Number(hashtag.posts_count) || 0;

  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Header */}
      <div className="sticky top-0 bg-background z-40 px-4 py-3 border-b border-border flex items-center gap-3">
        <button onClick={() => navigate(-1)}>
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div className="flex-1 flex items-center gap-2">
          <Hash className="w-5 h-5" />
          <span className="font-semibold">{hashtag.name}</span>
        </div>
        <Button
          size="sm"
          variant={isFollowing ? 'outline' : 'default'}
          disabled={isPending}
          onClick={() => isFollowing ? unfollow(hashtag.name) : follow(hashtag.name)}
        >
          {isFollowing ? 'Following' : 'Follow'}
        </Button>
      </div>

      {/* Stats */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center gap-6">
          <div>
            <p className="text-2xl font-bold">{postsCount.toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">posts</p>
          </div>
        </div>
      </div>

      {/* Posts grid */}
      {posts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16">
          <p className="text-sm text-muted-foreground">No posts yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-0.5 mt-2">
          {posts.map((post, index) => (
            <button
              key={post.id}
              onClick={() => navigate(`/profile/${post.user_id}`)}
              className="aspect-square relative group overflow-hidden bg-muted animate-fade-in"
              style={{ animationDelay: `${(index % 12) * 30}ms` }}
            >
              {post.image_url ? (
                <img
                  src={post.image_url}
                  alt="Post"
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                  <Hash className="w-8 h-8" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center gap-4">
                <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 text-white font-semibold text-sm">
                  <HeartIcon filled className="w-5 h-5" />
                  <span>{(Number(post.likes_count) || 0).toLocaleString()}</span>
                </div>
                <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 text-white font-semibold text-sm">
                  <CommentIcon className="w-5 h-5" />
                  <span>{(Number(post.comments_count) || 0).toLocaleString()}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default HashtagPage;
