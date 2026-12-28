import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { ReelCard } from '@/components/reels/ReelCard';
import { useReels } from '@/hooks/useReels';

const Reels = () => {
  const { data, isLoading, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useReels();
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const allReels = (() => {
    const flat = data?.pages.flatMap((page) => page.reels) ?? [];
    // `created_at` ties can let a reel appear in two pages; keep the first
    // occurrence so React keys stay unique and no reel renders twice.
    const seen = new Set<string>();
    return flat.filter((reel) => {
      if (seen.has(reel.id)) return false;
      seen.add(reel.id);
      return true;
    });
  })();

  // Track which reel is in view using IntersectionObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > 0.6) {
            const index = Number((entry.target as HTMLElement).dataset.index);
            setActiveIndex(index);

            // Load more when near the end
            if (index >= allReels.length - 3 && hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }
        });
      },
      { root: container, threshold: 0.6 }
    );

    const items = container.querySelectorAll('.reel-item');
    items.forEach((item) => observer.observe(item));

    return () => observer.disconnect();
  }, [allReels.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const scrollToIndex = (index: number) => {
    const container = containerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`.reel-item[data-index="${index}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (isLoading) {
    return (
      <div className="h-full w-full bg-black flex items-center justify-center">
        <div
          className="skeleton-premium rounded-xl"
          style={{ width: 'min(100%, calc((100svh - 4rem) * 9 / 16))', aspectRatio: '9 / 16' }}
        />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="h-full w-full bg-black flex items-center justify-center">
        <div className="empty-state">
          <p className="text-white text-lg font-semibold mb-2">Couldn't load reels</p>
          <p className="text-white/60 text-sm mb-4">Check your connection and try again.</p>
          <button
            onClick={() => refetch()}
            className="bg-white text-black font-semibold px-4 py-2 rounded-lg"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (allReels.length === 0) {
    return (
      <div className="h-full w-full bg-black flex items-center justify-center">
        <div className="empty-state">
          <div className="empty-state-icon" style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}>
            <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m22 8-6 4 6 4V8Z" />
              <rect x="2" y="6" width="14" height="12" rx="2" />
            </svg>
          </div>
          <p className="text-white text-lg font-semibold mb-2">No reels yet</p>
          <p className="text-white/60 text-sm">Be the first to share a reel!</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-black overflow-hidden">
      <div ref={containerRef} className="h-full w-full overflow-y-scroll snap-y snap-mandatory hide-scrollbar">
        {allReels.map((reel, index) => (
          <div
            key={reel.id}
            data-index={index}
            className="reel-item h-full w-full snap-start"
            style={{ scrollSnapAlign: 'start' }}
          >
            <ReelCard reel={reel} isActive={index === activeIndex} />
          </div>
        ))}

        {isFetchingNextPage && (
          <div className="h-full w-full flex items-center justify-center bg-black">
            <div
              className="skeleton-premium rounded-xl"
              style={{ width: 'min(100%, calc((100svh - 4rem) * 9 / 16))', aspectRatio: '9 / 16' }}
            />
          </div>
        )}
      </div>

      {/* Previous / next — IG parks these at the right edge of the viewport */}
      <div className="pointer-events-none absolute right-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 md:flex">
        <button
          onClick={() => scrollToIndex(Math.max(0, activeIndex - 1))}
          disabled={activeIndex === 0}
          aria-label="Previous reel"
          className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:pointer-events-none disabled:opacity-25"
        >
          <ChevronUp className="h-5 w-5" />
        </button>
        <button
          onClick={() => scrollToIndex(Math.min(allReels.length - 1, activeIndex + 1))}
          disabled={activeIndex >= allReels.length - 1}
          aria-label="Next reel"
          className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:pointer-events-none disabled:opacity-25"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};

export default Reels;
