import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { createSignedStorageUrl } from '@/lib/storageMedia';

export interface Highlight {
  id: string;
  user_id: string;
  name: string;
  cover_url: string | null;
  created_at: string;
  updated_at: string;
  stories: HighlightStory[];
}

export interface HighlightStory {
  id: string;
  highlight_id: string;
  story_id: string;
  position: number;
  created_at: string;
  story: {
    id: string;
    media_url: string;
    media_type: string | null;
    duration: number | null;
    created_at: string | null;
  };
}

export interface UserStory {
  id: string;
  media_url: string;
  media_type: string | null;
  duration: number | null;
  created_at: string | null;
  expires_at: string | null;
}

export const useHighlights = (userId?: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const targetUserId = userId || user?.id;

  const { data: highlights, isLoading } = useQuery({
    queryKey: ['highlights', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return [];

      const { data, error } = await api
        .from('highlights')
        .select(`
          *,
          highlight_stories (
            *,
            story:stories (
              id,
              media_url,
              media_type,
              duration,
              created_at
            )
          )
        `)
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const signedHighlights = await Promise.all((data || []).map(async h => ({
        ...h,
        cover_url: await createSignedStorageUrl('stories', h.cover_url),
        stories: await Promise.all((h.highlight_stories || []).map(async hs => ({
          ...hs,
          story: {
            ...hs.story,
            media_url: await createSignedStorageUrl('stories', hs.story?.media_url),
          },
        }))),
      })));

      return signedHighlights as Highlight[];
    },
    enabled: !!targetUserId,
  });

  // Fetch all stories for current user (for creating highlights)
  const { data: userStories } = useQuery({
    queryKey: ['user-stories-all', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];

      const { data, error } = await api
        .from('stories')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return Promise.all((data || []).map(async story => ({
        ...story,
        media_url: await createSignedStorageUrl('stories', story.media_url),
      }))) as Promise<UserStory[]>;
    },
    enabled: !!user?.id,
  });

  const createHighlight = useMutation({
    mutationFn: async ({ name, storyIds, coverUrl }: { name: string; storyIds: string[]; coverUrl?: string }) => {
      if (!user?.id) throw new Error('Not authenticated');

      // Create highlight
      const { data: highlight, error: highlightError } = await api
        .from('highlights')
        .insert({ user_id: user.id, name, cover_url: coverUrl || null })
        .select()
        .single();

      if (highlightError) throw highlightError;

      // Add stories to highlight
      if (storyIds.length > 0) {
        const highlightStories = storyIds.map((storyId, index) => ({
          highlight_id: highlight.id,
          story_id: storyId,
          position: index,
        }));

        const { error: storiesError } = await api
          .from('highlight_stories')
          .insert(highlightStories);

        if (storiesError) throw storiesError;
      }

      return highlight;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['highlights', user?.id] });
    },
  });

  const updateHighlight = useMutation({
    mutationFn: async ({ id, name, coverUrl }: { id: string; name: string; coverUrl?: string }) => {
      const { error } = await api
        .from('highlights')
        .update({ name, cover_url: coverUrl || null })
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['highlights', user?.id] });
    },
  });

  const deleteHighlight = useMutation({
    mutationFn: async (highlightId: string) => {
      const { error } = await api
        .from('highlights')
        .delete()
        .eq('id', highlightId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['highlights', user?.id] });
    },
  });

  const addStoriesToHighlight = useMutation({
    mutationFn: async ({ highlightId, storyIds }: { highlightId: string; storyIds: string[] }) => {
      const highlightStories = storyIds.map((storyId, index) => ({
        highlight_id: highlightId,
        story_id: storyId,
        position: index,
      }));

      const { error } = await api
        .from('highlight_stories')
        .insert(highlightStories);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['highlights', user?.id] });
    },
  });

  const removeStoryFromHighlight = useMutation({
    mutationFn: async ({ highlightId, storyId }: { highlightId: string; storyId: string }) => {
      const { error } = await api
        .from('highlight_stories')
        .delete()
        .eq('highlight_id', highlightId)
        .eq('story_id', storyId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['highlights', user?.id] });
    },
  });

  return {
    highlights: highlights || [],
    isLoading,
    userStories: userStories || [],
    createHighlight,
    updateHighlight,
    deleteHighlight,
    addStoriesToHighlight,
    removeStoryFromHighlight,
  };
};
