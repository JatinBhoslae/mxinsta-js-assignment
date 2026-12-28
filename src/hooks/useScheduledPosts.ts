import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export interface ScheduledPost {
  id: string;
  user_id: string;
  post_type: 'post' | 'reel';
  caption: string | null;
  location: string | null;
  media_urls: string[];
  scheduled_for: string;
  status: 'scheduled' | 'published' | 'failed' | 'cancelled';
  published_post_id: string | null;
  published_reel_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateScheduledPostData {
  post_type: 'post' | 'reel';
  caption?: string;
  location?: string;
  media_urls: string[];
  scheduled_for: string;
}

export const useScheduledPosts = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: scheduledPosts, isLoading } = useQuery({
    queryKey: ['scheduled-posts', user?.id],
    queryFn: async () => {
      if (!user) return [];
      
      const { data, error } = await api
        .from('scheduled_posts')
        .select('*')
        .eq('user_id', user.id)
        .order('scheduled_for', { ascending: true });

      if (error) throw error;
      return data as ScheduledPost[];
    },
    enabled: !!user,
  });

  const createScheduledPost = useMutation({
    mutationFn: async (data: CreateScheduledPostData) => {
      if (!user) throw new Error('Not authenticated');

      const { data: result, error } = await api
        .from('scheduled_posts')
        .insert({
          user_id: user.id,
          post_type: data.post_type,
          caption: data.caption || null,
          location: data.location || null,
          media_urls: data.media_urls,
          scheduled_for: data.scheduled_for,
        })
        .select()
        .single();

      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scheduled-posts'] });
      toast({
        title: 'Scheduled!',
        description: 'Your post has been scheduled for publishing.',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const updateScheduledPost = useMutation({
    mutationFn: async ({ id, ...updates }: Partial<ScheduledPost> & { id: string }) => {
      const { error } = await api
        .from('scheduled_posts')
        .update(updates)
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scheduled-posts'] });
    },
  });

  const cancelScheduledPost = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api
        .from('scheduled_posts')
        .update({ status: 'cancelled' })
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scheduled-posts'] });
      toast({
        title: 'Cancelled',
        description: 'Scheduled post has been cancelled.',
      });
    },
  });

  const deleteScheduledPost = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api
        .from('scheduled_posts')
        .delete()
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scheduled-posts'] });
      toast({
        title: 'Deleted',
        description: 'Scheduled post has been deleted.',
      });
    },
  });

  const pendingPosts = scheduledPosts?.filter(p => p.status === 'scheduled') || [];
  const publishedPosts = scheduledPosts?.filter(p => p.status === 'published') || [];
  const cancelledPosts = scheduledPosts?.filter(p => p.status === 'cancelled') || [];

  return {
    scheduledPosts,
    pendingPosts,
    publishedPosts,
    cancelledPosts,
    isLoading,
    createScheduledPost,
    updateScheduledPost,
    cancelScheduledPost,
    deleteScheduledPost,
  };
};
