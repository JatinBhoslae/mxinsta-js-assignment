import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PullToRefreshProps {
  onRefresh: () => Promise<unknown> | void;
  children: React.ReactNode;
  /** Minimum pull distance to trigger refresh */
  threshold?: number;
}

/** IG-style pull-to-refresh. Only activates on touch devices when scrolled to top. */
export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  children,
  threshold = 70,
}) => {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || refreshing) return;
      startY.current = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy > 0 && window.scrollY <= 0) {
        // Damped pull
        setPull(Math.min(dy * 0.5, threshold * 1.5));
      }
    };
    const onTouchEnd = async () => {
      if (startY.current === null) return;
      startY.current = null;
      if (pull >= threshold) {
        setRefreshing(true);
        setPull(threshold);
        try {
          await onRefresh();
        } finally {
          setRefreshing(false);
          setPull(0);
        }
      } else {
        setPull(0);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [pull, refreshing, threshold, onRefresh]);

  const visible = pull > 0 || refreshing;

  return (
    <>
      <div
        className={cn(
          'fixed top-0 left-0 right-0 z-40 flex items-center justify-center pointer-events-none transition-opacity',
          visible ? 'opacity-100' : 'opacity-0'
        )}
        style={{ height: pull, transform: `translateY(${Math.max(0, pull - 30)}px)` }}
      >
        <Loader2
          className={cn(
            'w-6 h-6 text-muted-foreground',
            refreshing ? 'animate-spin' : ''
          )}
          style={{
            transform: refreshing ? undefined : `rotate(${pull * 4}deg)`,
          }}
        />
      </div>
      <div
        style={{
          transform: `translateY(${pull}px)`,
          transition: pull === 0 ? 'transform 200ms ease' : undefined,
        }}
      >
        {children}
      </div>
    </>
  );
};
