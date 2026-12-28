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

export interface BlockedUser {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export const useBlockedUsers = () => {
  return useQuery({
    queryKey: ['blocked-users'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/data/blocked-users`, { headers: getHeaders() });
      if (!res.ok) return [];
      return await res.json() as BlockedUser[];
    },
  });
};

export const useToggleBlock = () => {
  const queryClient = useQueryClient();

  const block = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`${API_BASE}/data/block/${userId}`, {
        method: 'POST',
        headers: getHeaders(),
      });
      if (!res.ok) throw new Error('Failed to block user');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] });
      queryClient.invalidateQueries({ queryKey: ['suggested-users'] });
    },
  });

  const unblock = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`${API_BASE}/data/block/${userId}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      if (!res.ok) throw new Error('Failed to unblock user');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] });
    },
  });

  return {
    block: (userId: string) => block.mutateAsync(userId),
    unblock: (userId: string) => unblock.mutateAsync(userId),
    isPending: block.isPending || unblock.isPending,
  };
};

export interface SuggestedUser {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  followers_count: number;
  mutual_count: number;
}

export const useSuggestedUsers = () => {
  return useQuery({
    queryKey: ['suggested-users'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/data/suggested-users`, { headers: getHeaders() });
      if (!res.ok) return [];
      return await res.json() as SuggestedUser[];
    },
  });
};
