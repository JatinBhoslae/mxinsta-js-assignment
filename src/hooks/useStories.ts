import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { createSignedStorageUrl } from '@/lib/storageMedia';

export interface StoryWithProfile {
  id: string;
  user_id: string;
  media_url: string;
  media_type: string;
  duration: number;
  created_at: string;
  expires_at: string;
  profile: {
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  } | null;
  hasViewed: boolean;
}

export interface GroupedStories {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  stories: StoryWithProfile[];
  hasUnviewed: boolean;
  isOwn: boolean;
}

export const useStories = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Fetch all active stories (not expired) grouped by user
  const { data: groupedStories, isLoading, refetch } = useQuery({
    queryKey: ['stories'],
    queryFn: async () => {
      // Fetch stories that haven't expired
      const { data: storiesData, error } = await api
        .from('stories')
        .select('*')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: true });

      if (error) throw error;
      if (!storiesData || storiesData.length === 0) return [];

      // Fetch profiles
      const userIds = [...new Set(storiesData.map(s => s.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', userIds);

      const profileMap = new Map(profiles?.map(p => [p.user_id, p]) || []);

      // Fetch viewed stories for current user
      let viewedStoryIds: Set<string> = new Set();
      if (user?.id) {
        const { data: views } = await api
          .from('story_views')
          .select('story_id')
          .eq('viewer_id', user.id);
        viewedStoryIds = new Set(views?.map(v => v.story_id) || []);
      }

      // Map stories with profiles
      const storiesWithProfile: StoryWithProfile[] = await Promise.all(
        storiesData.map(async s => ({
          ...s,
          media_url: await createSignedStorageUrl('stories', s.media_url),
          profile: profileMap.get(s.user_id) || null,
          hasViewed: viewedStoryIds.has(s.id),
        }))
      );

      // Group by user
      const grouped = new Map<string, GroupedStories>();
      
      for (const story of storiesWithProfile) {
        const existing = grouped.get(story.user_id);
        if (existing) {
          existing.stories.push(story);
          if (!story.hasViewed) existing.hasUnviewed = true;
        } else {
          grouped.set(story.user_id, {
            userId: story.user_id,
            username: story.profile?.username || 'user',
            displayName: story.profile?.display_name || 'User',
            avatarUrl: story.profile?.avatar_url,
            isVerified: story.profile?.is_verified || false,
            stories: [story],
            hasUnviewed: !story.hasViewed,
            isOwn: story.user_id === user?.id,
          });
        }
      }

      // Sort: own stories first, then by unviewed
      const result = Array.from(grouped.values()).sort((a, b) => {
        if (a.isOwn) return -1;
        if (b.isOwn) return 1;
        if (a.hasUnviewed && !b.hasUnviewed) return -1;
        if (!a.hasUnviewed && b.hasUnviewed) return 1;
        return 0;
      });

      return result;
    },
    enabled: true,
    refetchInterval: 60000, // Refetch every minute to check for expired stories
  });

  // Upload story mutation
  const uploadStoryMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!user?.id) throw new Error('Not authenticated');

      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;
      const mediaType = file.type.startsWith('video') ? 'video' : 'image';

      // Upload to storage
      const { error: uploadError } = await api.storage
        .from('stories')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = api.storage
        .from('stories')
        .getPublicUrl(fileName);

      // Create story record
      const { data, error } = await api
        .from('stories')
        .insert({
          user_id: user.id,
          media_url: publicUrl,
          media_type: mediaType,
          duration: mediaType === 'video' ? 15 : 5,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stories'] });
      toast({
        title: 'Story posted!',
        description: 'Your story will be visible for 24 hours.',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to upload story.',
        variant: 'destructive',
      });
    },
  });

  // Mark story as viewed
  const markAsViewedMutation = useMutation({
    mutationFn: async (storyId: string) => {
      if (!user?.id) return;
      
      // Check if already viewed
      const { data: existing } = await api
        .from('story_views')
        .select('id')
        .eq('story_id', storyId)
        .eq('viewer_id', user.id)
        .maybeSingle();

      if (existing) return; // Already viewed

      const { error } = await api
        .from('story_views')
        .insert({
          story_id: storyId,
          viewer_id: user.id,
        });

      if (error && !error.message.includes('duplicate')) throw error;
    },
  });

  return {
    groupedStories: groupedStories || [],
    isLoading,
    uploadStory: (file: File) => uploadStoryMutation.mutateAsync(file),
    isUploading: uploadStoryMutation.isPending,
    markAsViewed: (storyId: string) => markAsViewedMutation.mutate(storyId),
    refetch,
  };
};

export const useUserStories = (userId: string) => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['stories', userId],
    queryFn: async () => {
      const { data, error } = await api
        .from('stories')
        .select('*')
        .eq('user_id', userId)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: true });

      if (error) throw error;

      // Check which ones are viewed
      let viewedStoryIds: Set<string> = new Set();
      if (user?.id && data) {
        const { data: views } = await api
          .from('story_views')
          .select('story_id')
          .eq('viewer_id', user.id)
          .in('story_id', data.map(s => s.id));
        viewedStoryIds = new Set(views?.map(v => v.story_id) || []);
      }

      return data
        ? Promise.all(data.map(async s => ({
            ...s,
            media_url: await createSignedStorageUrl('stories', s.media_url),
            hasViewed: viewedStoryIds.has(s.id),
          })))
        : [];
    },
    enabled: !!userId,
  });
};
