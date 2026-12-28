import { useState, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

export const useLikes = (postId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [optimisticCount, setOptimisticCount] = useState<number | null>(null);

  // Check if current user has liked this post
  const { data: isLiked, isLoading: isLikedLoading } = useQuery({
    queryKey: ['likes', postId, user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await api
        .from('likes')
        .select('id')
        .eq('post_id', postId)
        .eq('user_id', user.id)
        .maybeSingle();
      return !!data;
    },
    enabled: !!user?.id && !!postId,
  });

  // Get likes count for post
  const { data: likesCount } = useQuery({
    queryKey: ['likes-count', postId],
    queryFn: async () => {
      const { count } = await api
        .from('likes')
        .select('*', { count: 'exact', head: true })
        .eq('post_id', postId);
      return count || 0;
    },
    enabled: !!postId,
  });

  // Like mutation
  const likeMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const { error } = await api
        .from('likes')
        .insert({ user_id: user.id, post_id: postId });
      if (error) throw error;
    },
    onMutate: () => {
      setOptimisticLiked(true);
      setOptimisticCount((prev) => (prev ?? likesCount ?? 0) + 1);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['likes', postId] });
      queryClient.invalidateQueries({ queryKey: ['likes-count', postId] });
    },
    onError: () => {
      setOptimisticLiked(null);
      setOptimisticCount(null);
    },
  });

  // Unlike mutation
  const unlikeMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const { error } = await api
        .from('likes')
        .delete()
        .eq('user_id', user.id)
        .eq('post_id', postId);
      if (error) throw error;
    },
    onMutate: () => {
      setOptimisticLiked(false);
      setOptimisticCount((prev) => Math.max(0, (prev ?? likesCount ?? 0) - 1));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['likes', postId] });
      queryClient.invalidateQueries({ queryKey: ['likes-count', postId] });
    },
    onError: () => {
      setOptimisticLiked(null);
      setOptimisticCount(null);
    },
  });

  // Real-time subscription
  useEffect(() => {
    const channel = api
      .channel(`likes-${postId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'likes',
          filter: `post_id=eq.${postId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['likes-count', postId] });
          queryClient.invalidateQueries({ queryKey: ['likes', postId] });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [postId, queryClient]);

  const toggleLike = useCallback(() => {
    const currentlyLiked = optimisticLiked ?? isLiked;
    if (currentlyLiked) {
      unlikeMutation.mutate();
    } else {
      likeMutation.mutate();
    }
  }, [optimisticLiked, isLiked, likeMutation, unlikeMutation]);

  return {
    isLiked: optimisticLiked ?? isLiked ?? false,
    likesCount: optimisticCount ?? likesCount ?? 0,
    toggleLike,
    isLoading: isLikedLoading,
    isPending: likeMutation.isPending || unlikeMutation.isPending,
  };
};

export const useSaves = (postId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: isSaved } = useQuery({
    queryKey: ['saves', postId, user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await api
        .from('saves')
        .select('id')
        .eq('post_id', postId)
        .eq('user_id', user.id)
        .maybeSingle();
      return !!data;
    },
    enabled: !!user?.id && !!postId,
  });

  const saveKey = ['saves', postId, user?.id];

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const { error } = await api
        .from('saves')
        .insert({ user_id: user.id, post_id: postId });
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: saveKey });
      const previous = queryClient.getQueryData<boolean>(saveKey);
      queryClient.setQueryData(saveKey, true);
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(saveKey, context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saves', postId] });
    },
  });

  const unsaveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not authenticated');
      const { error } = await api
        .from('saves')
        .delete()
        .eq('user_id', user.id)
        .eq('post_id', postId);
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: saveKey });
      const previous = queryClient.getQueryData<boolean>(saveKey);
      queryClient.setQueryData(saveKey, false);
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(saveKey, context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saves', postId] });
    },
  });

  const toggleSave = useCallback(() => {
    if (isSaved) {
      unsaveMutation.mutate();
    } else {
      saveMutation.mutate();
    }
  }, [isSaved, saveMutation, unsaveMutation]);

  return {
    isSaved: isSaved ?? false,
    toggleSave,
  };
};
