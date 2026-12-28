import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

export interface ReelWithProfile {
  id: string;
  user_id: string;
  video_url: string;
  thumbnail_url: string | null;
  caption: string | null;
  audio_name: string | null;
  audio_artist: string | null;
  audio_track_id: string | null;
  remix_parent_id: string | null;
  is_remixable: boolean | null;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  views_count: number;
  comments_disabled: boolean;
  created_at: string;
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
}

const REELS_PER_PAGE = 10;

export const useReels = () => {
  const { user } = useAuth();

  return useInfiniteQuery({
    queryKey: ['reels', user?.id],
    queryFn: async ({ pageParam = 0 }: { pageParam?: number }) => {
      // Fetch reels
      // `created_at` has many ties (seed data), so a range page boundary can
      // split a tie group differently between requests and the same reel lands
      // in two pages. The `id` tiebreaker makes the sort total and stable.
      const { data: reelsData, error } = await api
        .from('reels')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pageParam * REELS_PER_PAGE, (pageParam + 1) * REELS_PER_PAGE - 1);

      if (error) throw error;
      if (!reelsData?.length) return { reels: [], nextPage: undefined };

      // Fetch profiles
      const userIds = [...new Set(reelsData.map(r => r.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', userIds);

      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));

      const reels = reelsData.map(reel => ({
        ...reel,
        profile: profileMap.get(reel.user_id) || {
          user_id: reel.user_id,
          username: 'unknown',
          display_name: 'Unknown',
          avatar_url: null,
          is_verified: false,
        },
      })) as ReelWithProfile[];

      return {
        reels,
        nextPage: reelsData.length === REELS_PER_PAGE ? pageParam + 1 : undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });
};

// Hook for reel likes (uses reel_id instead of post_id)
export const useReelLikes = (reelId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: isLiked } = useQuery({
    queryKey: ['reel-liked', reelId, user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await api
        .from('likes')
        .select('id')
        .eq('reel_id', reelId)
        .eq('user_id', user.id)
        .maybeSingle();
      return !!data;
    },
    enabled: !!user?.id && !!reelId,
  });

  const { data: likesCount } = useQuery({
    queryKey: ['reel-likes-count', reelId],
    queryFn: async () => {
      const { count } = await api
        .from('likes')
        .select('*', { count: 'exact', head: true })
        .eq('reel_id', reelId);
      return count || 0;
    },
    enabled: !!reelId,
  });

  const toggleLike = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const liked = isLiked ?? false;
      if (liked) {
        const { error } = await api
          .from('likes')
          .delete()
          .eq('user_id', user.id)
          .eq('reel_id', reelId);
        if (error) throw error;
      } else {
        const { error } = await api
          .from('likes')
          .insert({ user_id: user.id, reel_id: reelId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reel-liked', reelId] });
      queryClient.invalidateQueries({ queryKey: ['reel-likes-count', reelId] });
    },
  });

  return {
    isLiked: isLiked ?? false,
    likesCount: likesCount ?? 0,
    toggleLike: () => toggleLike.mutate(),
    isPending: toggleLike.isPending,
  };
};

// Hook for reel saves
export const useReelSaves = (reelId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: isSaved } = useQuery({
    queryKey: ['reel-saved', reelId, user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await api
        .from('saves')
        .select('id')
        .eq('reel_id', reelId)
        .eq('user_id', user.id)
        .maybeSingle();
      return !!data;
    },
    enabled: !!user?.id && !!reelId,
  });

  const toggleSave = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const saved = isSaved ?? false;
      if (saved) {
        const { error } = await api
          .from('saves')
          .delete()
          .eq('user_id', user.id)
          .eq('reel_id', reelId);
        if (error) throw error;
      } else {
        const { error } = await api
          .from('saves')
          .insert({ user_id: user.id, reel_id: reelId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reel-saved', reelId] });
    },
  });

  return {
    isSaved: isSaved ?? false,
    toggleSave: () => toggleSave.mutate(),
  };
};

// Hook for reel comments
export const useReelComments = (reelId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: comments, isLoading } = useQuery({
    queryKey: ['reel-comments', reelId],
    queryFn: async () => {
      const { data: commentsData, error } = await api
        .from('comments')
        .select('*')
        .eq('reel_id', reelId)
        .is('parent_id', null)
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!commentsData?.length) return [];

      const userIds = [...new Set(commentsData.map(c => c.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', userIds);

      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));

      return commentsData.map(c => ({
        ...c,
        profile: profileMap.get(c.user_id) || null,
      }));
    },
    enabled: !!reelId,
  });

  const { data: commentsCount } = useQuery({
    queryKey: ['reel-comments-count', reelId],
    queryFn: async () => {
      const { count } = await api
        .from('comments')
        .select('*', { count: 'exact', head: true })
        .eq('reel_id', reelId);
      return count || 0;
    },
    enabled: !!reelId,
  });

  const addComment = useMutation({
    mutationFn: async (text: string) => {
      if (!user?.id) throw new Error('Not authenticated');
      const { error } = await api
        .from('comments')
        .insert({ user_id: user.id, reel_id: reelId, text: text.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reel-comments', reelId] });
      queryClient.invalidateQueries({ queryKey: ['reel-comments-count', reelId] });
    },
  });

  return {
    comments: comments ?? [],
    commentsCount: commentsCount ?? 0,
    isLoading,
    addComment: (text: string) => addComment.mutateAsync(text),
    isAddingComment: addComment.isPending,
  };
};

// Increment view count
export const useIncrementReelView = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (reelId: string) => {
      const { data } = await api
        .from('reels')
        .select('views_count')
        .eq('id', reelId)
        .single();
      const current = data?.views_count ?? 0;
      await api
        .from('reels')
        .update({ views_count: current + 1 })
        .eq('id', reelId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reels'] });
    },
  });
};

// Fetch the creator profile of a remix parent reel
export interface RemixParentProfile {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
}

export const useRemixParent = (remixParentId: string | null) => {
  return useQuery({
    queryKey: ['remix-parent', remixParentId],
    queryFn: async (): Promise<RemixParentProfile | null> => {
      if (!remixParentId) return null;
      const { data: reel, error } = await api
        .from('reels')
        .select('user_id')
        .eq('id', remixParentId)
        .maybeSingle();
      if (error || !reel) return null;

      const { data: profile } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .eq('user_id', reel.user_id)
        .maybeSingle();

      return (profile as RemixParentProfile) ?? null;
    },
    enabled: !!remixParentId,
  });
};
