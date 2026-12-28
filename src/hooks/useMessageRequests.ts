import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

export interface MessageRequest {
  request_id: string;
  conversation_id: string;
  sender_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  last_message: string | null;
  message_created_at: string;
  created_at: string;
}

export function useMessageRequests() {
  return useQuery<MessageRequest[]>({
    queryKey: ['message-requests'],
    queryFn: async () => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) return [];
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/message-requests`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 30_000,
  });
}

export function useAcceptMessageRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) throw new Error('Not authenticated');
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/message-requests/${conversationId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) throw new Error('Failed to accept');
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['message-requests'] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}

export function useDeleteMessageRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) throw new Error('Not authenticated');
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/message-requests/${conversationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) throw new Error('Failed to delete');
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['message-requests'] });
    },
  });
}

export function useToggleVanishMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ conversationId, enabled }: { conversationId: string; enabled: boolean }) => {
      const { data, error } = await api.auth.getSession();
      if (error || !data.session) throw new Error('Not authenticated');
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/conversations/${conversationId}/vanish-mode`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error('Failed to toggle vanish mode');
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}
