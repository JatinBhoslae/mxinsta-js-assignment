import { useEffect, useRef, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

// Update the current user's activity status and last_seen
export const usePresenceTracker = () => {
  const { user } = useAuth();
  const intervalRef = useRef<ReturnType<typeof setInterval>>();

  useEffect(() => {
    if (!user?.id) return;

    const updatePresence = async (isActive: boolean) => {
      await api
        .from('profiles')
        .update({
          is_active: isActive,
          last_seen: new Date().toISOString(),
        })
        .eq('user_id', user.id);
    };

    updatePresence(true);
    intervalRef.current = setInterval(() => updatePresence(true), 30000);

    const handleVisibilityChange = () => {
      updatePresence(!document.hidden);
    };

    const handleBeforeUnload = () => updatePresence(false);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(intervalRef.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      updatePresence(false);
    };
  }, [user?.id]);
};

// Hook that provides online status checking and typing indicators
export const usePresence = () => {
  const { user } = useAuth();
  const [typingUsers, setTypingUsers] = useState<Map<string, boolean>>(new Map());
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [lastSeenMap, setLastSeenMap] = useState<Map<string, string>>(new Map());

  // Check if a user is online
  const isOnline = (userId: string): boolean => {
    return onlineUsers.has(userId);
  };

  // Get a user's last_seen timestamp (ISO string) if known
  const getLastSeen = (userId: string): string | null => {
    return lastSeenMap.get(userId) || null;
  };

  // Check if a user is typing in a conversation
  const isTyping = (conversationId: string, userId: string): boolean => {
    return typingUsers.has(`${conversationId}:${userId}`);
  };

  // Send typing indicator
  const sendTyping = (conversationId: string | null, isTyping: boolean) => {
    if (!conversationId || !user?.id) return;
    api
      .channel(`typing-${conversationId}`)
      .send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: user.id, isTyping },
      });
  };

  // Subscribe to a user's online status
  const subscribeToUser = (userId: string) => {
    // Fetch initial status
    api
      .from('profiles')
      .select('is_active, last_seen')
      .eq('user_id', userId)
      .single()
      .then(({ data }) => {
        if (data?.last_seen) {
          setLastSeenMap(prev => {
            const next = new Map(prev);
            next.set(userId, data.last_seen);
            return next;
          });
        }
        if (data?.is_active) {
          setOnlineUsers(prev => new Set(prev).add(userId));
        }
      });

    // Subscribe to changes
    const channel = api
      .channel(`presence-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newRecord = payload.new as any;
          if (newRecord.last_seen) {
            setLastSeenMap(prev => {
              const next = new Map(prev);
              next.set(userId, newRecord.last_seen);
              return next;
            });
          }
          setOnlineUsers(prev => {
            const next = new Set(prev);
            if (newRecord.is_active) {
              next.add(userId);
            } else {
              next.delete(userId);
            }
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  };

  // Subscribe to typing indicators for a conversation
  const subscribeToTyping = (conversationId: string, otherUserId: string) => {
    const channel = api
      .channel(`typing-${conversationId}`)
      .on('broadcast', { event: 'typing' }, (payload: any) => {
        if (payload.payload?.userId === otherUserId) {
          setTypingUsers(prev => {
            const next = new Map(prev);
            const key = `${conversationId}:${otherUserId}`;
            if (payload.payload.isTyping) {
              next.set(key, true);
            } else {
              next.delete(key);
            }
            return next;
          });
        }
      })
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  };

  return { isOnline, getLastSeen, isTyping, sendTyping, subscribeToUser, subscribeToTyping };
};
