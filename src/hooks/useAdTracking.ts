import { useEffect, useRef } from 'react';
import { api } from '@/integrations/api/client';

const seenImpressions = new Set<string>();

export function useAdImpression(promotionId?: string, enabled = true) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!enabled || !promotionId || !ref.current) return;
    if (seenImpressions.has(promotionId)) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting && !seenImpressions.has(promotionId)) {
            seenImpressions.add(promotionId);
            api.rpc('record_ad_event', {
              promotion_id: promotionId,
              event_type: 'impression',
            });
          }
        });
      },
      { threshold: 0.5 }
    );
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, [promotionId, enabled]);
  return ref;
}

export async function trackAdClick(promotionId: string) {
  await api.rpc('record_ad_event', { promotion_id: promotionId, event_type: 'click' });
}
