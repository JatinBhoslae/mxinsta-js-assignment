import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export interface CommentWithProfile {
  id: string;
  text: string;
  created_at: string;
  likes_count: number;
  user_id: string;
  post_id: string;
  reel_id?: string;
  parent_id: string | null;
  profile: {
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  } | null;
  replies?: CommentWithProfile[];
  isLiked?: boolean;
}

export const useComments = (postId: string, type: 'post' | 'reel' = 'post') => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const targetColumn = type === 'reel' ? 'reel_id' : 'post_id';

  // Fetch top-level comments with replies
  const { data: comments, isLoading } = useQuery({
    queryKey: ['comments', postId, type],
    queryFn: async () => {
      // Fetch top-level comments
      const { data: topComments, error } = await api
        .from('comments')
        .select('*')
        .eq(targetColumn, postId)
        .is('parent_id', null)
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!topComments?.length) return [];

      // Fetch replies
      const { data: replies } = await api
        .from('comments')
        .select('*')
        .eq(targetColumn, postId)
        .not('parent_id', 'is', null)
        .order('created_at', { ascending: true });

      // Fetch profiles for all comments
      const allComments = [...topComments, ...(replies || [])];
      const userIds = [...new Set(allComments.map(c => c.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', userIds);

      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));

      // Fetch current user's comment likes
      let likedCommentIds = new Set<string>();
      if (user?.id) {
        const { data: myLikes } = await api
          .from('comment_likes')
          .select('comment_id')
          .in('comment_id', allComments.map(c => c.id))
          .eq('user_id', user.id);
        likedCommentIds = new Set((myLikes ?? []).map(l => l.comment_id));
      }

      // Build reply map
      const replyMap = new Map<string, CommentWithProfile[]>();
      (replies || []).forEach(reply => {
        const parentId = reply.parent_id;
        if (!replyMap.has(parentId)) replyMap.set(parentId, []);
        replyMap.get(parentId)!.push({
          ...reply,
          profile: profileMap.get(reply.user_id) || null,
          isLiked: likedCommentIds.has(reply.id),
        });
      });

      return topComments.map(c => ({
        ...c,
        profile: profileMap.get(c.user_id) || null,
        isLiked: likedCommentIds.has(c.id),
        replies: replyMap.get(c.id) || [],
      })) as CommentWithProfile[];
    },
    enabled: !!postId,
  });

  // Get comments count
  const { data: commentsCount } = useQuery({
    queryKey: ['comments-count', postId, type],
    queryFn: async () => {
      const { count } = await api
        .from('comments')
        .select('*', { count: 'exact', head: true })
        .eq(targetColumn, postId);
      return count || 0;
    },
    enabled: !!postId,
  });

  // Add comment mutation (supports parent_id for replies)
  const addCommentMutation = useMutation({
    mutationFn: async ({ text, parentId }: { text: string; parentId?: string }) => {
      if (!user?.id) throw new Error('Not authenticated');
      const insertData: Record<string, any> = {
        user_id: user.id,
        text: text.trim(),
      };
      insertData[targetColumn] = postId;
      if (parentId) insertData.parent_id = parentId;

      const { data, error } = await api
        .from('comments')
        .insert(insertData)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', postId, type] });
      queryClient.invalidateQueries({ queryKey: ['comments-count', postId, type] });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to add comment.',
        variant: 'destructive',
      });
    },
  });

  // Like/unlike comment
  const toggleCommentLikeMutation = useMutation({
    mutationFn: async ({ commentId, isLiked }: { commentId: string; isLiked: boolean }) => {
      if (!user?.id) throw new Error('Not authenticated');
      if (isLiked) {
        const { error } = await api
          .from('comment_likes')
          .delete()
          .eq('user_id', user.id)
          .eq('comment_id', commentId);
        if (error) throw error;
      } else {
        const { error } = await api
          .from('comment_likes')
          .insert({ user_id: user.id, comment_id: commentId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', postId, type] });
    },
  });

  // Delete comment mutation
  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: string) => {
      const { error } = await api
        .from('comments')
        .delete()
        .eq('id', commentId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', postId, type] });
      queryClient.invalidateQueries({ queryKey: ['comments-count', postId, type] });
    },
  });

  // Real-time subscription for comments
  useEffect(() => {
    const channel = api
      .channel(`comments-${postId}-${type}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'comments',
          filter: `${targetColumn}=eq.${postId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['comments', postId, type] });
          queryClient.invalidateQueries({ queryKey: ['comments-count', postId, type] });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [postId, type, targetColumn, queryClient]);

  return {
    comments: comments || [],
    commentsCount: commentsCount || 0,
    isLoading,
    addComment: (text: string, parentId?: string) => addCommentMutation.mutateAsync({ text, parentId }),
    toggleCommentLike: (commentId: string, isLiked: boolean) =>
      toggleCommentLikeMutation.mutate({ commentId, isLiked }),
    deleteComment: (commentId: string) => deleteCommentMutation.mutate(commentId),
    isAddingComment: addCommentMutation.isPending,
  };
};
