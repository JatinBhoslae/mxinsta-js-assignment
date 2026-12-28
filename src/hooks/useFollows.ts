import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export const useFollowStatus = (targetUserId: string | undefined) => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['follow-status', user?.id, targetUserId],
    queryFn: async () => {
      if (!user?.id || !targetUserId || user.id === targetUserId) return false;

      const { data, error } = await api
        .from('follows')
        .select('id')
        .eq('follower_id', user.id)
        .eq('following_id', targetUserId)
        .maybeSingle();

      if (error) throw error;
      return !!data;
    },
    enabled: !!user?.id && !!targetUserId && user.id !== targetUserId,
  });
};

export const useToggleFollow = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ targetUserId, isFollowing }: { targetUserId: string; isFollowing: boolean }) => {
      if (!user?.id) throw new Error('Not authenticated');

      if (isFollowing) {
        // Unfollow
        const { error } = await api
          .from('follows')
          .delete()
          .eq('follower_id', user.id)
          .eq('following_id', targetUserId);

        if (error) throw error;
        return { action: 'unfollowed' };
      } else {
        // Follow
        const { error } = await api
          .from('follows')
          .insert({
            follower_id: user.id,
            following_id: targetUserId
          });

        if (error) throw error;
        return { action: 'followed' };
      }
    },
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['follow-status', user?.id, variables.targetUserId] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['followers'] });
      queryClient.invalidateQueries({ queryKey: ['following'] });
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: 'Failed to update follow status.',
        variant: 'destructive',
      });
    }
  });
};

export const useFollowers = (userId: string | undefined) => {
  return useQuery({
    queryKey: ['followers', userId],
    queryFn: async () => {
      if (!userId) return [];

      const { data, error } = await api
        .from('follows')
        .select('follower_id')
        .eq('following_id', userId);

      if (error) throw error;

      if (!data?.length) return [];

      const { data: profiles, error: profilesError } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified, is_private, account_type, bio, followers_count, following_count, posts_count, website_url, creator_category, business_category')
        .in('user_id', data.map(f => f.follower_id));

      if (profilesError) throw profilesError;
      return profiles || [];
    },
    enabled: !!userId,
  });
};

export const useFollowing = (userId: string | undefined) => {
  return useQuery({
    queryKey: ['following', userId],
    queryFn: async () => {
      if (!userId) return [];

      const { data, error } = await api
        .from('follows')
        .select('following_id')
        .eq('follower_id', userId);

      if (error) throw error;

      if (!data?.length) return [];

      const { data: profiles, error: profilesError } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified, is_private, account_type, bio, followers_count, following_count, posts_count, website_url, creator_category, business_category')
        .in('user_id', data.map(f => f.following_id));

      if (profilesError) throw profilesError;
      return profiles || [];
    },
    enabled: !!userId,
  });
};

export const useFollowingIds = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['following-ids', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      const { data, error } = await api
        .from('follows')
        .select('following_id')
        .eq('follower_id', user.id);

      if (error) throw error;
      return data?.map(f => f.following_id) || [];
    },
    enabled: !!user?.id,
  });
};
