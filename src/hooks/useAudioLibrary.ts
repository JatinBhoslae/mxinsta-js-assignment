import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

export interface AudioTrack {
  id: string;
  title: string;
  artist: string;
  audio_url: string;
  cover_image: string | null;
  duration_seconds: number | null;
  usage_count: number;
  is_trending: boolean;
  is_browsable?: boolean;
}

// Browse the audio library: browsable tracks ordered by usage_count desc.
// If searchQuery is provided, filter by title/artist (case-insensitive).
export function useAudioLibrary(searchQuery?: string) {
  const query = (searchQuery ?? '').trim();
  return useQuery({
    queryKey: ['audio-library', query],
    queryFn: async () => {
      let req = api
        .from('audio_tracks')
        .select('*')
        .eq('is_browsable', true);
      if (query) {
        req = req.or(`title.ilike.%${query}%,artist.ilike.%${query}%`);
      }
      const { data, error } = await req.order('usage_count', { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as AudioTrack[];
    },
  });
}

export const useTrendingAudio = () => {
  return useQuery({
    queryKey: ['trending-audio'],
    queryFn: async () => {
      const { data, error } = await api
        .from('audio_tracks')
        .select('*')
        .order('usage_count', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data || []) as AudioTrack[];
    },
  });
};

export const useSearchAudio = (query: string) => {
  return useQuery({
    queryKey: ['audio-search', query],
    queryFn: async () => {
      if (!query.trim()) return [];
      const { data, error } = await api
        .from('audio_tracks')
        .select('*')
        .or(`title.ilike.%${query}%,artist.ilike.%${query}%`)
        .limit(20);
      if (error) throw error;
      return (data || []) as AudioTrack[];
    },
    enabled: query.length > 0,
  });
};

export const useSavedAudio = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: saved = [] } = useQuery({
    queryKey: ['saved-audio', user?.id],
    queryFn: async () => {
      const { data, error } = await api
        .from('saved_audio')
        .select(`
          *,
          audio_tracks(*)
        `)
        .eq('user_id', user?.id);
      if (error) throw error;
      return (data || []).map(s => s.audio_tracks) as AudioTrack[];
    },
    enabled: !!user?.id,
  });

  const saveAudio = useMutation({
    mutationFn: async (audioId: string) => {
      const { error } = await api
        .from('saved_audio')
        .insert({ user_id: user?.id, audio_id: audioId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saved-audio', user?.id] });
    },
  });

  const unsaveAudio = useMutation({
    mutationFn: async (audioId: string) => {
      const { error } = await api
        .from('saved_audio')
        .delete()
        .eq('user_id', user?.id)
        .eq('audio_id', audioId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['saved-audio', user?.id] });
    },
  });

  return {
    saved,
    saveAudio: (id: string) => saveAudio.mutate(id),
    unsaveAudio: (id: string) => unsaveAudio.mutate(id),
  };
};

// Fetch a single audio track by id
export const useAudioTrack = (audioTrackId: string | null) => {
  return useQuery({
    queryKey: ['audio-track', audioTrackId],
    queryFn: async (): Promise<AudioTrack | null> => {
      if (!audioTrackId) return null;
      const { data, error } = await api
        .from('audio_tracks')
        .select('*')
        .eq('id', audioTrackId)
        .maybeSingle();
      if (error) throw error;
      return (data as AudioTrack) ?? null;
    },
    enabled: !!audioTrackId,
  });
};
