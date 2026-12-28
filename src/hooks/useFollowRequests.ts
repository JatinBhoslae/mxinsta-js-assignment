import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export interface FollowRequest {
  id: string;
  requester_id: string;
  target_id: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  updated_at: string;
  requester_profile?: {
    username: string;
    display_name: string;
    avatar_url: string | null;
  };
}

// Check if current user has a pending request to target user
export const useFollowRequestStatus = (targetUserId: string | undefined) => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['follow-request-status', user?.id, targetUserId],
    queryFn: async () => {
      if (!user?.id || !targetUserId || user.id === targetUserId) return null;

      const { data, error } = await api
        .from('follow_requests')
        .select('*')
        .eq('requester_id', user.id)
        .eq('target_id', targetUserId)
        .eq('status', 'pending')
        .maybeSingle();

      if (error) throw error;
      return data;
    },
    enabled: !!user?.id && !!targetUserId && user.id !== targetUserId,
  });
};

// Get pending follow requests for current user
export const usePendingFollowRequests = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['pending-follow-requests', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      const { data, error } = await api
        .from('follow_requests')
        .select('*')
        .eq('target_id', user.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data?.length) return [];

      // Fetch requester profiles
      const requesterIds = data.map(r => r.requester_id);
      const { data: profiles, error: profilesError } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .in('user_id', requesterIds);

      if (profilesError) throw profilesError;

      const profileMap = new Map(profiles?.map(p => [p.user_id, p]) || []);

      return data.map(request => ({
        ...request,
        requester_profile: profileMap.get(request.requester_id) || undefined
      })) as FollowRequest[];
    },
    enabled: !!user?.id,
  });
};

// Send a follow request
export const useSendFollowRequest = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (targetUserId: string) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('follow_requests')
        .insert({
          requester_id: user.id,
          target_id: targetUserId,
          status: 'pending'
        });

      if (error) throw error;
    },
    onSuccess: (_, targetUserId) => {
      queryClient.invalidateQueries({ queryKey: ['follow-request-status', user?.id, targetUserId] });
      toast({
        title: 'Request sent',
        description: 'Your follow request has been sent.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to send follow request.',
        variant: 'destructive',
      });
    }
  });
};

// Cancel a follow request
export const useCancelFollowRequest = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (targetUserId: string) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('follow_requests')
        .delete()
        .eq('requester_id', user.id)
        .eq('target_id', targetUserId);

      if (error) throw error;
    },
    onSuccess: (_, targetUserId) => {
      queryClient.invalidateQueries({ queryKey: ['follow-request-status', user?.id, targetUserId] });
    }
  });
};

// Approve or reject a follow request
export const useRespondToFollowRequest = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ requestId, requesterId, action }: { requestId: string; requesterId: string; action: 'approve' | 'reject' }) => {
      if (!user?.id) throw new Error('Not authenticated');

      if (action === 'approve') {
        // Update request status
        const { error: updateError } = await api
          .from('follow_requests')
          .update({ status: 'approved' })
          .eq('id', requestId);

        if (updateError) throw updateError;

        // Create the follow relationship
        const { error: followError } = await api
          .from('follows')
          .insert({
            follower_id: requesterId,
            following_id: user.id
          });

        if (followError) throw followError;
      } else {
        // Delete the request
        const { error } = await api
          .from('follow_requests')
          .delete()
          .eq('id', requestId);

        if (error) throw error;
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['pending-follow-requests', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['follow-status'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['followers'] });
      toast({
        title: variables.action === 'approve' ? 'Request approved' : 'Request declined',
        description: variables.action === 'approve' 
          ? 'They can now see your posts.'
          : 'Follow request has been declined.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to respond to follow request.',
        variant: 'destructive',
      });
    }
  });
};
