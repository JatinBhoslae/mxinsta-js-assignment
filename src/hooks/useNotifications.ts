import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';

export interface NotificationWithDetails {
  id: string;
  user_id: string;
  actor_id: string;
  type: 'follow' | 'follow_request' | 'like' | 'comment' | 'scheduled_published' | 'scheduled_failed';
  post_id: string | null;
  comment_id: string | null;
  is_read: boolean;
  created_at: string;
  actor: {
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
  post?: {
    id: string;
    images: string[];
  };
  comment?: {
    text: string;
  };
}

export const useNotifications = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      // Fetch notifications
      const { data: notificationsData, error } = await api
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      if (!notificationsData || notificationsData.length === 0) return [];

      // Get unique actor IDs
      const actorIds = [...new Set(notificationsData.map(n => n.actor_id))];
      
      // Fetch actor profiles
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', actorIds);

      const profilesMap = new Map(profiles?.map(p => [p.user_id, p]) || []);

      // Get unique post IDs
      const postIds = notificationsData
        .filter(n => n.post_id)
        .map(n => n.post_id as string);

      // Fetch posts with images
      let postsMap = new Map();
      if (postIds.length > 0) {
        const { data: posts } = await api
          .from('posts')
          .select('id')
          .in('id', postIds);

        const { data: postImages } = await api
          .from('post_images')
          .select('post_id, image_url, position')
          .in('post_id', postIds)
          .order('position', { ascending: true });

        posts?.forEach(post => {
          const images = postImages
            ?.filter(img => img.post_id === post.id)
            .map(img => img.image_url) || [];
          postsMap.set(post.id, { id: post.id, images });
        });
      }

      // Get unique comment IDs
      const commentIds = notificationsData
        .filter(n => n.comment_id)
        .map(n => n.comment_id as string);

      // Fetch comments
      let commentsMap = new Map();
      if (commentIds.length > 0) {
        const { data: comments } = await api
          .from('comments')
          .select('id, text')
          .in('id', commentIds);

        comments?.forEach(c => commentsMap.set(c.id, { text: c.text }));
      }

      // Combine data
      return notificationsData.map(notification => {
        const actor = profilesMap.get(notification.actor_id);
        return {
          ...notification,
          type: notification.type as 'follow' | 'follow_request' | 'like' | 'comment' | 'scheduled_published' | 'scheduled_failed',
          actor: actor || {
            username: 'unknown',
            display_name: 'Unknown User',
            avatar_url: null,
            is_verified: false,
          },
          post: notification.post_id ? postsMap.get(notification.post_id) : undefined,
          comment: notification.comment_id ? commentsMap.get(notification.comment_id) : undefined,
        };
      }) as NotificationWithDetails[];
    },
    enabled: !!user?.id,
  });

  // Count unread notifications
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ['notifications-unread-count', user?.id],
    queryFn: async () => {
      if (!user?.id) return 0;

      const { count, error } = await api
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error) throw error;
      return count || 0;
    },
    enabled: !!user?.id,
  });

  // Mark notification as read
  const markAsReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await api
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  // Mark all as read
  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) return;

      const { error } = await api
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  // Real-time subscription
  useEffect(() => {
    if (!user?.id) return;

    const channel = api
      .channel('notifications-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
          queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  return {
    notifications,
    isLoading,
    unreadCount,
    markAsRead: markAsReadMutation.mutate,
    markAllAsRead: markAllAsReadMutation.mutate,
  };
};
