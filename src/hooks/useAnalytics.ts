import { useQuery } from '@tanstack/react-query';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const getHeaders = () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export interface AnalyticsData {
  totals: {
    posts: number;
    reels: number;
    followers: number;
    following: number;
    totalLikes: number;
    totalComments: number;
  };
  days?: number;
  followerGrowth: Array<{ date: string; gained: number }>;
  engagement: Array<{ date: string; likes: number; comments: number; saves: number }>;
  topPosts: Array<{
    id: string;
    caption: string | null;
    likes_count: number;
    comments_count: number;
    created_at: string;
    image_url: string | null;
  }>;
  topReels: Array<{
    id: string;
    caption: string | null;
    views_count: number;
    likes_count: number;
    comments_count: number;
    thumbnail_url: string | null;
  }>;
}

/** Analytics time-range options (days back from today). */
export type AnalyticsRange = 7 | 14 | 30;

const toNum = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const normalizeAnalytics = (raw: AnalyticsData): AnalyticsData => ({
  ...raw,
  totals: {
    posts: toNum(raw?.totals?.posts),
    reels: toNum(raw?.totals?.reels),
    followers: toNum(raw?.totals?.followers),
    following: toNum(raw?.totals?.following),
    totalLikes: toNum(raw?.totals?.totalLikes),
    totalComments: toNum(raw?.totals?.totalComments),
  },
  followerGrowth: (raw?.followerGrowth ?? []).map((d) => ({
    date: d.date,
    gained: toNum(d.gained),
  })),
  engagement: (raw?.engagement ?? []).map((d) => ({
    date: d.date,
    likes: toNum(d.likes),
    comments: toNum(d.comments),
    saves: toNum(d.saves),
  })),
  topPosts: raw?.topPosts ?? [],
  topReels: raw?.topReels ?? [],
});

export const useAnalytics = (days: AnalyticsRange = 30) => {
  return useQuery({
    queryKey: ['analytics', days],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/data/analytics/overview?range=${days}d`, { headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to load analytics');
      return normalizeAnalytics(await res.json() as AnalyticsData);
    },
  });
};