import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';

export interface Conversation {
  id: string;
  created_at: string;
  updated_at: string;
  vanish_mode?: boolean | null;
  participants: {
    user_id: string;
    profile: {
      username: string;
      display_name: string;
      avatar_url: string | null;
      is_verified: boolean;
    };
  }[];
  last_message?: {
    text: string;
    sender_id: string;
    created_at: string;
  };
  unread_count: number;
}

export const useConversations = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['conversations', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      // Get all conversations the user is part of
      const { data: participations, error: partError } = await api
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', user.id);

      if (partError) throw partError;
      if (!participations?.length) return [];

      const conversationIds = participations.map(p => p.conversation_id);

      // Get conversation details with participants
      const { data: conversations, error: convError } = await api
        .from('conversations')
        .select('*')
        .in('id', conversationIds)
        .order('updated_at', { ascending: false });

      if (convError) throw convError;

      // Get all participants for these conversations
      const { data: allParticipants, error: allPartError } = await api
        .from('conversation_participants')
        .select('conversation_id, user_id')
        .in('conversation_id', conversationIds);

      if (allPartError) throw allPartError;

      // Get profiles for all participants (excluding current user)
      const otherUserIds = [...new Set(
        allParticipants
          ?.filter(p => p.user_id !== user.id)
          .map(p => p.user_id) || []
      )];

      const { data: profiles, error: profilesError } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', otherUserIds);

      if (profilesError) throw profilesError;

      // Get last message for each conversation
      const { data: lastMessages, error: msgError } = await api
        .from('messages')
        .select('conversation_id, text, sender_id, created_at')
        .in('conversation_id', conversationIds)
        .order('created_at', { ascending: false });

      if (msgError) throw msgError;

      // Get unread counts
      const { data: unreadMessages, error: unreadError } = await api
        .from('messages')
        .select('conversation_id')
        .in('conversation_id', conversationIds)
        .neq('sender_id', user.id)
        .is('read_at', null);

      if (unreadError) throw unreadError;

      // Build conversation objects
      const conversationsWithDetails: Conversation[] = conversations?.map(conv => {
        const convParticipants = allParticipants
          ?.filter(p => p.conversation_id === conv.id && p.user_id !== user.id)
          .map(p => ({
            user_id: p.user_id,
            profile: profiles?.find(pr => pr.user_id === p.user_id) || {
              username: 'unknown',
              display_name: 'Unknown User',
              avatar_url: null,
              is_verified: false
            }
          })) || [];

        const lastMsg = lastMessages?.find(m => m.conversation_id === conv.id);
        const unreadCount = unreadMessages?.filter(m => m.conversation_id === conv.id).length || 0;

        return {
          ...conv,
          participants: convParticipants,
          last_message: lastMsg ? {
            text: lastMsg.text,
            sender_id: lastMsg.sender_id,
            created_at: lastMsg.created_at
          } : undefined,
          unread_count: unreadCount
        };
      }) || [];

      return conversationsWithDetails;
    },
    enabled: !!user?.id,
  });

  // Real-time subscription for new messages
  useEffect(() => {
    if (!user?.id) return;

    const channel = api
      .channel('conversations-updates')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages'
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['conversations', user.id] });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  return query;
};

export const useConversation = (conversationId: string | null) => {
  return useQuery<Conversation | null>({
    queryKey: ['conversation', conversationId],
    queryFn: async () => {
      if (!conversationId) return null;
      const { data, error } = await api
        .from('conversations')
        .select('*')
        .eq('id', conversationId)
        .single();
      if (error) throw error;
      return data as Conversation;
    },
    enabled: !!conversationId,
  });
};

export const useCreateConversation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (otherUserId: string) => {
      if (!user?.id) throw new Error('Not authenticated');

      // Check if conversation already exists between these users
      const { data: myConvs } = await api
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', user.id);

      if (myConvs?.length) {
        const { data: existingConv } = await api
          .from('conversation_participants')
          .select('conversation_id')
          .eq('user_id', otherUserId)
          .in('conversation_id', myConvs.map(c => c.conversation_id));

        if (existingConv?.length) {
          return existingConv[0].conversation_id;
        }
      }

      const { data: conversationId, error } = await (api as any)
        .rpc('create_conversation_with_participant', { other_user_id: otherUserId });

      if (error) throw error;

      return conversationId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};

/**
 * Mute/unmute a conversation (item #11). Updates is_muted column.
 */
export const useToggleMuteConversation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ conversationId, mute }: { conversationId: string; mute: boolean }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('conversations')
        .update({ is_muted: mute })
        .eq('id', conversationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};

/**
 * Pin/unpin a conversation (item #11). Updates is_pinned column.
 */
export const useTogglePinConversation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ conversationId, pin }: { conversationId: string; pin: boolean }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('conversations')
        .update({ is_pinned: pin })
        .eq('id', conversationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};

/**
 * Archive/unarchive a conversation (item #11). Updates is_archived column.
 */
export const useToggleArchiveConversation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ conversationId, archive }: { conversationId: string; archive: boolean }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('conversations')
        .update({ is_archived: archive })
        .eq('id', conversationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};

/**
 * Delete conversation for current user (item #11).
 * Sets hidden_at on conversation_participants to soft-delete from user's list.
 */
export const useDeleteConversation = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (conversationId: string) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { error } = await api
        .from('conversation_participants')
        .update({ hidden_at: new Date().toISOString() })
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};
