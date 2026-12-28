import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExplorePosts, type ExplorePost } from '@/hooks/useExplore';
import { HeartIcon, CommentIcon, ReelsIcon } from '@/components/icons/InstagramIcons';

interface ExploreGridProps {
  onPostClick?: (post: ExplorePost) => void;
}

// Vary the tile aspect ratios to create a masonry-style visual rhythm.
const aspectForIndex = (index: number) => {
  const mod = index % 7;
  if (mod === 0) return 'aspect-[4/5]';
  if (mod === 3) return 'aspect-[5/4]';
  return 'aspect-square';
};

export const ExploreGrid: React.FC<ExploreGridProps> = ({ onPostClick }) => {
  const navigate = useNavigate();
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useExplorePosts();
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const posts = data?.pages.flatMap(page => page.posts) ?? [];

  // Infinite scroll
  useEffect(() => {
    const element = loadMoreRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0.1, rootMargin: '200px' }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleClick = (post: ExplorePost) => {
    if (onPostClick) {
      onPostClick(post);
    } else {
      // Open the post detail page
      navigate(`/post/${post.id}`);
    }
  };

  if (isLoading) {
    return (
      <div className="columns-3 gap-1 [&>*]:mb-1">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className={`skeleton-premium ${aspectForIndex(i)}`}
          />
        ))}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">
          <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.5-3.5a2 2 0 0 0-2.8 0L6 21" />
          </svg>
        </div>
        <p className="empty-state-title">No posts to explore</p>
        <p className="empty-state-description">Check back later for more content!</p>
      </div>
    );
  }

  return (
    <>
      <div className="columns-3 gap-1 [&>*]:mb-1">
        {posts.map((post, index) => (
          <button
            key={post.id}
            onClick={() => handleClick(post)}
            className={`block w-full break-inside-avoid relative group overflow-hidden bg-muted animate-fade-in ${aspectForIndex(index)}`}
            style={{ animationDelay: `${(index % 12) * 30}ms` }}
          >
            <img
              src={post.image_url}
              alt="Post"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
            />

            {/* Hover overlay with stats */}
            <div className="ig-grid-overlay absolute inset-0 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-4">
              <div className="flex items-center gap-1 text-white font-semibold text-sm">
                <HeartIcon filled className="w-5 h-5" />
                <span className="tabular-nums">{post.likes_count.toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-1 text-white font-semibold text-sm">
                <CommentIcon className="w-5 h-5" />
                <span className="tabular-nums">{post.comments_count.toLocaleString()}</span>
              </div>
            </div>

            {/* Reels indicator */}
            {post.is_video && (
              <div className="absolute top-2 right-2">
                <ReelsIcon className="w-5 h-5 text-white drop-shadow-lg" />
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Load more trigger */}
      <div ref={loadMoreRef} className="h-4">
        {isFetchingNextPage && (
          <div className="columns-3 gap-1 [&>*]:mb-1 py-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className={`skeleton-premium ${aspectForIndex(i)}`}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
};
