import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

export interface Hashtag {
  id: string;
  name: string;
  posts_count: number;
}

export interface HashtagPost {
  id: string;
  user_id: string;
  caption: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  image_url: string | null;
  username: string;
  avatar_url: string | null;
  is_verified: boolean;
}

// Search hashtags
export const useSearchHashtags = (query: string) => {
  return useQuery({
    queryKey: ['hashtag-search', query],
    queryFn: async () => {
      if (!query.trim()) return [];
      const { data, error } = await api.functions.invoke('hashtag-search', {
        method: 'GET',
        headers: {},
        body: {},
      });
      // Fallback: use direct fetch
      if (error) {
        const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/data/hashtags/search?q=${encodeURIComponent(query)}`);
        if (!res.ok) return [];
        return await res.json() as Hashtag[];
      }
      return data as Hashtag[];
    },
    enabled: query.length > 0,
  });
};

// Get trending hashtags
export const useTrendingHashtags = () => {
  return useQuery({
    queryKey: ['trending-hashtags'],
    queryFn: async () => {
      const API_BASE = import.meta.env.VITE_API_URL || '/api';
      const res = await fetch(`${API_BASE}/data/hashtags/trending`);
      if (!res.ok) return [];
      return await res.json() as Hashtag[];
    },
  });
};

// Get hashtag page data
export const useHashtagPage = (name: string) => {
  return useQuery({
    queryKey: ['hashtag-page', name],
    queryFn: async () => {
      const API_BASE = import.meta.env.VITE_API_URL || '/api';
      const token = localStorage.getItem('mxinsta_token');
      const res = await fetch(`${API_BASE}/data/hashtags/${encodeURIComponent(name.toLowerCase())}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to load hashtag');
      const json = await res.json() as {
        hashtag: Hashtag | null;
        posts: HashtagPost[];
        isFollowing: boolean;
      };
      return {
        hashtag: json.hashtag ?? null,
        posts: Array.isArray(json.posts) ? json.posts : [],
        isFollowing: !!json.isFollowing,
      };
    },
    enabled: !!name,
  });
};

// Follow/unfollow hashtag
export const useToggleHashtagFollow = () => {
  const queryClient = useQueryClient();

  const follow = useMutation({
    mutationFn: async (name: string) => {
      const API_BASE = import.meta.env.VITE_API_URL || '/api';
      const token = localStorage.getItem('mxinsta_token');
      const res = await fetch(`${API_BASE}/data/hashtags/${encodeURIComponent(name.toLowerCase())}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to follow hashtag');
    },
    onSuccess: (_data, name) => {
      queryClient.invalidateQueries({ queryKey: ['hashtag-page', name.toLowerCase()] });
    },
  });

  const unfollow = useMutation({
    mutationFn: async (name: string) => {
      const API_BASE = import.meta.env.VITE_API_URL || '/api';
      const token = localStorage.getItem('mxinsta_token');
      const res = await fetch(`${API_BASE}/data/hashtags/${encodeURIComponent(name.toLowerCase())}/follow`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to unfollow hashtag');
    },
    onSuccess: (_data, name) => {
      queryClient.invalidateQueries({ queryKey: ['hashtag-page', name.toLowerCase()] });
    },
  });

  return {
    follow: (name: string) => follow.mutateAsync(name),
    unfollow: (name: string) => unfollow.mutateAsync(name),
    isPending: follow.isPending || unfollow.isPending,
  };
};

// Parse caption for hashtags and return renderable segments
export const parseCaption = (caption: string): Array<{ type: 'text' | 'hashtag' | 'mention'; content: string }> => {
  const segments: Array<{ type: 'text' | 'hashtag' | 'mention'; content: string }> = [];
  const regex = /(#([a-zA-Z0-9_]+)|@([a-zA-Z0-9_.]+))/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(caption)) !== null) {
    // Add text before the match
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: caption.slice(lastIndex, match.index) });
    }
    // Add the hashtag or mention
    if (match[2]) {
      segments.push({ type: 'hashtag', content: match[2] });
    } else if (match[3]) {
      segments.push({ type: 'mention', content: match[3] });
    }
    lastIndex = regex.lastIndex;
  }

  // Add remaining text
  if (lastIndex < caption.length) {
    segments.push({ type: 'text', content: caption.slice(lastIndex) });
  }

  return segments;
};
