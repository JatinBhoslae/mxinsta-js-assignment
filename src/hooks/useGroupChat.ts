import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const getHeaders = () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export interface GroupParticipant {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  is_admin: boolean;
}

export const useCreateGroupChat = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ title, participantIds, groupAvatar }: {
      title: string;
      participantIds: string[];
      groupAvatar?: string;
    }) => {
      const res = await fetch(`${API_BASE}/data/group-chats`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ title, participantIds, groupAvatar }),
      });
      if (!res.ok) throw new Error('Failed to create group chat');
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
};

export const useGroupParticipants = (conversationId: string | null) => {
  return useQuery({
    queryKey: ['group-participants', conversationId],
    queryFn: async () => {
      if (!conversationId) return [];
      const res = await fetch(`${API_BASE}/data/conversations/${conversationId}/participants`, {
        headers: getHeaders(),
      });
      if (!res.ok) return [];
      return await res.json() as GroupParticipant[];
    },
    enabled: !!conversationId,
  });
};

// Close Friends
export interface CloseFriend {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
}

export const useCloseFriends = () => {
  const queryClient = useQueryClient();

  const { data: friends = [] } = useQuery({
    queryKey: ['close-friends'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/data/close-friends`, { headers: getHeaders() });
      if (!res.ok) return [];
      return await res.json() as CloseFriend[];
    },
  });

  const addFriend = useMutation({
    mutationFn: async (userId: string) => {
      await fetch(`${API_BASE}/data/close-friends/${userId}`, {
        method: 'POST',
        headers: getHeaders(),
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['close-friends'] }),
  });

  const removeFriend = useMutation({
    mutationFn: async (userId: string) => {
      await fetch(`${API_BASE}/data/close-friends/${userId}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['close-friends'] }),
  });

  return {
    friends,
    addFriend: (userId: string) => addFriend.mutate(userId),
    removeFriend: (userId: string) => removeFriend.mutate(userId),
  };
};

// Data Export
export const useDataExport = () => {
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`${API_BASE}/data/data-export`, { headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to export data');
      return await res.json();
    },
  });
};
