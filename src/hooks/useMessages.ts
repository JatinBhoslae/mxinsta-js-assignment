import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  text: string;
  created_at: string;
  read_at: string | null;
  message_type?: string;
  media_url?: string | null;
  is_edited?: boolean | null;
  is_unsent?: boolean | null;
  shared_post_id?: string | null;
  shared_reel_id?: string | null;
  shared_profile_id?: string | null;
  reply_to_id?: string | null;
  reactions?: Record<string, string[]> | null;
  metadata?: Record<string, any> | null;
  sender?: {
    username: string;
    display_name: string;
    avatar_url: string | null;
  };
}

export const useMessages = (conversationId: string | null) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['messages', conversationId],
    queryFn: async () => {
      if (!conversationId) return [];

      const { data: messages, error } = await api
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (error) throw error;

      // Get sender profiles
      const senderIds = [...new Set(messages?.map(m => m.sender_id) || [])];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .in('user_id', senderIds);

      return messages?.map(msg => ({
        ...msg,
        sender: profiles?.find(p => p.user_id === msg.sender_id)
      })) as Message[];
    },
    enabled: !!conversationId && !!user?.id,
  });

  // Real-time subscription
  useEffect(() => {
    if (!conversationId || !user?.id) return;

    const channel = api
      .channel(`messages-${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        async (payload) => {
          const newMessage = payload.new as Message;
          
          // Get sender profile
          const { data: profile } = await api
            .from('profiles')
            .select('user_id, username, display_name, avatar_url')
            .eq('user_id', newMessage.sender_id)
            .single();

          const messageWithSender = {
            ...newMessage,
            sender: profile
          };

          queryClient.setQueryData(['messages', conversationId], (old: Message[] = []) => {
            if (old.some(m => m.id === newMessage.id)) return old;
            return [...old, messageWithSender];
          });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [conversationId, user?.id, queryClient]);

  return query;
};

export const useSendMessage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ conversationId, text, replyToId, messageType, mediaUrl, metadata }: {
      conversationId: string;
      text: string;
      replyToId?: string | null;
      messageType?: string;
      mediaUrl?: string | null;
      metadata?: Record<string, any> | null;
    }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const insertPayload: Record<string, any> = {
        conversation_id: conversationId,
        sender_id: user.id,
        text,
      };
      if (replyToId) {
        insertPayload.reply_to_id = replyToId;
      }
      if (messageType) {
        insertPayload.message_type = messageType;
      }
      if (mediaUrl !== undefined) {
        insertPayload.media_url = mediaUrl;
      }
      if (metadata !== undefined) {
        insertPayload.metadata = metadata;
      }

      const { data, error } = await api
        .from('messages')
        .insert(insertPayload)
        .select()
        .single();

      if (error) throw error;

      // Update conversation's updated_at
      await api
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);

      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  });
};

export const useMarkAsRead = () => {
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (conversationId: string) => {
      if (!user?.id) return;

      await api
        .from('messages')
        .update({ read_at: new Date().toISOString() })
        .eq('conversation_id', conversationId)
        .neq('sender_id', user.id)
        .is('read_at', null);
    }
  });
};

export const useToggleReaction = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ messageId, emoji, conversationId }: { messageId: string; emoji: string; conversationId: string }) => {
      if (!user?.id) throw new Error('Not authenticated');

      // Fetch current reactions
      const { data: msg, error: fetchError } = await api
        .from('messages')
        .select('reactions')
        .eq('id', messageId)
        .single();
      if (fetchError) throw fetchError;

      const reactions: Record<string, string[]> = (msg?.reactions as Record<string, string[]>) || {};
      const users = reactions[emoji] || [];
      if (users.includes(user.id)) {
        reactions[emoji] = users.filter((uid) => uid !== user.id);
        if (reactions[emoji].length === 0) delete reactions[emoji];
      } else {
        reactions[emoji] = [...users, user.id];
      }

      const { error: updateError } = await api
        .from('messages')
        .update({ reactions })
        .eq('id', messageId);
      if (updateError) throw updateError;

      return { messageId, reactions, conversationId };
    },
    onMutate: ({ messageId, emoji, conversationId }) => {
      if (!user?.id) return;
      queryClient.setQueryData(['messages', conversationId], (old: Message[] = []) => {
        return old.map((m) => {
          if (m.id !== messageId) return m;
          const reactions: Record<string, string[]> = { ...(m.reactions || {}) };
          const users = reactions[emoji] || [];
          if (users.includes(user.id)) {
            reactions[emoji] = users.filter((uid) => uid !== user.id);
            if (reactions[emoji].length === 0) delete reactions[emoji];
          } else {
            reactions[emoji] = [...users, user.id];
          }
          return { ...m, reactions };
        });
      });
    },
    onError: (_err, variables) => {
      queryClient.invalidateQueries({ queryKey: ['messages', variables.conversationId] });
    },
  });
};

// Unsend a message: mark as unsent, clear text and media
export const useUnsendMessage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ messageId, conversationId }: { messageId: string; conversationId: string }) => {
      const { error } = await api
        .from('messages')
        .update({ is_unsent: true, text: '', media_url: null })
        .eq('id', messageId);
      if (error) throw error;
    },
    onMutate: ({ messageId, conversationId }) => {
      queryClient.setQueryData(['messages', conversationId], (old: Message[] = []) =>
        old.map((m) =>
          m.id === messageId ? { ...m, is_unsent: true, text: '', media_url: null } : m
        )
      );
    },
    onError: (_err, variables) => {
      queryClient.invalidateQueries({ queryKey: ['messages', variables.conversationId] });
    },
  });
};

// Edit a message: update text and set is_edited
export const useEditMessage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ messageId, conversationId, text }: { messageId: string; conversationId: string; text: string }) => {
      const { error } = await api
        .from('messages')
        .update({ text, is_edited: true })
        .eq('id', messageId);
      if (error) throw error;
    },
    onMutate: ({ messageId, conversationId, text }) => {
      queryClient.setQueryData(['messages', conversationId], (old: Message[] = []) =>
        old.map((m) => (m.id === messageId ? { ...m, text, is_edited: true } : m))
      );
    },
    onError: (_err, variables) => {
      queryClient.invalidateQueries({ queryKey: ['messages', variables.conversationId] });
    },
  });
};

// Forward a message to another conversation
export const useForwardMessage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      targetConversationId,
      message,
      forwardedFromName,
    }: {
      targetConversationId: string;
      message: Message;
      forwardedFromName: string;
    }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const insertPayload: Record<string, any> = {
        conversation_id: targetConversationId,
        sender_id: user.id,
        text: message.text || '',
        message_type: message.message_type || 'text',
        metadata: { forwarded_from: forwardedFromName },
      };
      if (message.media_url) {
        insertPayload.media_url = message.media_url;
      }
      if (message.shared_post_id) insertPayload.shared_post_id = message.shared_post_id;
      if (message.shared_reel_id) insertPayload.shared_reel_id = message.shared_reel_id;
      if (message.shared_profile_id) insertPayload.shared_profile_id = message.shared_profile_id;

      const { data, error } = await api
        .from('messages')
        .insert(insertPayload)
        .select()
        .single();
      if (error) throw error;

      // Update target conversation's updated_at
      await api
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', targetConversationId);

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
};
