import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

export interface Note {
  id: string;
  content: string;
  audience: 'followers' | 'close_friends';
  created_at: string;
  expires_at: string;
  user_id: string;
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
  is_verified?: boolean;
}

/** Fetch notes from people the user follows (for DM page sidebar). */
export function useNotesFeed() {
  return useQuery<Note[]>({
    queryKey: ['notes-feed'],
    queryFn: async () => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) return [];
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/notes/feed`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 60_000,
  });
}

/** Fetch the current user's active note. */
export function useMyNote() {
  return useQuery<Note | null>({
    queryKey: ['my-note'],
    queryFn: async () => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) return null;
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/notes/mine`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 30_000,
  });
}

/** Create or update the current user's note. */
export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ content, audience = 'followers' }: { content: string; audience?: string }) => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) throw new Error('Not authenticated');
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ content, audience }),
      });
      if (!res.ok) throw new Error('Failed to create note');
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-note'] });
      qc.invalidateQueries({ queryKey: ['notes-feed'] });
    },
  });
}

/** Delete the current user's note. */
export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) throw new Error('Not authenticated');
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/notes`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) throw new Error('Failed to delete note');
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-note'] });
      qc.invalidateQueries({ queryKey: ['notes-feed'] });
    },
  });
}
