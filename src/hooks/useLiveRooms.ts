import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

// Live Rooms
export interface LiveRoom {
  id: string;
  host_id: string;
  title: string;
  status: string;
  listener_count: number;
  speaker_count: number;
  scheduled_live_at?: string | null;
  created_at: string;
  host?: { username: string; display_name: string; avatar_url: string | null };
}

/**
 * Live rooms list.
 *
 * Rooms are either 'live' (joinable now) or 'scheduled' (upcoming, with
 * scheduled_live_at). Both are shown — scheduled rooms render as "Scheduled"
 * cards instead of pretending to be joinable. 'ended' rooms are hidden.
 */
export const useLiveRooms = () => {
  return useQuery({
    queryKey: ['live-rooms'],
    queryFn: async () => {
      const { data, error } = await api
        .from('live_rooms')
        .select('*')
        .in('status', ['live', 'scheduled'])
        .order('created_at', { ascending: false });
      if (error) throw error;

      // Fetch host profiles
      const hostIds = [...new Set(data?.map(r => r.host_id) || [])];
      const { data: hosts } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .in('user_id', hostIds);

      return (data || []).map(room => ({
        ...room,
        host: hosts?.find(h => h.user_id === room.host_id),
      })) as LiveRoom[];
    },
    refetchInterval: 30000,
  });
};

export const useCreateLiveRoom = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (title: string) => {
      if (!user) throw new Error('Not signed in');
      // status defaults to 'live' in the DB; be explicit so the new room shows
      // up in the live list immediately.
      const { data, error } = await api
        .from('live_rooms')
        .insert({ host_id: user.id, title, status: 'live' })
        .select()
        .single();
      if (error) throw error;

      // Add host as participant (best-effort: the room is joinable either way).
      await api
        .from('live_room_participants')
        .insert({ room_id: data.id, user_id: user.id, role: 'host' });

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['live-rooms'] });
    },
  });
};

export const useJoinLiveRoom = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ roomId, role = 'listener' }: { roomId: string; role?: string }) => {
      const { error } = await api
        .from('live_room_participants')
        .insert({ room_id: roomId, user_id: user?.id, role });
      if (error && error.code !== '23505') throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['live-rooms'] });
    },
  });
};

// ============================================================================
// LIVE ROOM VIEWER APIs — the room row comes from the generic /data route;
// guest queueing goes through the dedicated server routes (host-only invite,
// cap enforcement) which the api shim can't express. Same fetch pattern
// as useAnalytics / useMessageRequests.
// ============================================================================
const ROOM_API = import.meta.env.VITE_API_URL || '/api';

const roomHeaders = (): Record<string, string> => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export interface LiveRoomGuest {
  id: string;
  room_id: string;
  user_id: string;
  state: 'pending' | 'accepted' | 'removed';
  joined_at: string | null;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified?: boolean;
}

async function roomFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ROOM_API}/data/live-rooms/${path}`, {
    ...init,
    headers: roomHeaders(),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      msg = body.error || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

/** One room + host profile (null when the id doesn't resolve). */
export const useLiveRoom = (roomId: string | undefined) => {
  return useQuery({
    queryKey: ['live-room', roomId],
    queryFn: async () => {
      if (!roomId) return null;
      const { data, error } = await api
        .from('live_rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: host } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .eq('user_id', data.host_id)
        .maybeSingle();
      return { ...(data as LiveRoom), host: host ?? undefined } as LiveRoom & { host?: any };
    },
    enabled: !!roomId,
    refetchInterval: 3000,
  });
};

/** Guest queue (pending + accepted) for the room's tile grid / host approvals. */
export const useRoomGuests = (roomId: string | undefined) => {
  return useQuery({
    queryKey: ['live-room-guests', roomId],
    queryFn: async () => {
      if (!roomId) return [] as LiveRoomGuest[];
      return roomFetch<LiveRoomGuest[]>(`${roomId}/guests`);
    },
    enabled: !!roomId,
    refetchInterval: 5000,
  });
};

/** Viewer hand-raise: queue myself as a pending guest. */
export const useRaiseHand = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roomId: string) =>
      roomFetch(`${roomId}/invite-guest`, {
        method: 'POST',
        body: JSON.stringify({ request: true }),
      }),
    onSuccess: (_d, roomId) => qc.invalidateQueries({ queryKey: ['live-room-guests', roomId] }),
  });
};

/** Host admits/declines a pending guest, or a guest leaves their own seat. */
export const useRespondGuest = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ roomId, guestId, action }: { roomId: string; guestId?: string; action: 'accept' | 'decline' | 'leave' | 'remove' }) =>
      roomFetch(`${roomId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ guest_id: guestId, action }),
      }),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['live-room-guests', v.roomId] }),
  });
};

/** Host ends the room (generic PATCH is owner-pinned to host_id server-side). */
export const useEndLiveRoom = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roomId: string) => {
      const { error } = await api
        .from('live_rooms')
        .update({ status: 'ended', ended_at: new Date().toISOString() })
        .eq('id', roomId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['live-rooms'] });
      qc.invalidateQueries({ queryKey: ['live-room'] });
    },
  });
};

// Reels Remix
export const useCreateRemix = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      parentReelId,
      videoUrl,
      caption,
      remixType = 'side-by-side',
    }: {
      parentReelId: string;
      videoUrl: string;
      caption: string;
      remixType?: string;
    }) => {
      const { data, error } = await api
        .from('reels')
        .insert({
          user_id: user?.id,
          video_url: videoUrl,
          caption,
          remix_parent_id: parentReelId,
          remix_type: remixType,
          status: 'published',
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reels'] });
    },
  });
};

// Multiple Accounts
export const useLinkedAccounts = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: linked = [] } = useQuery({
    queryKey: ['linked-accounts', user?.id],
    queryFn: async () => {
      const { data, error } = await api
        .from('linked_accounts')
        .select(`
          linked_user_id,
          profiles!linked_accounts_linked_user_id_fkey(user_id, username, display_name, avatar_url)
        `)
        .eq('primary_user_id', user?.id);
      if (error) throw error;
      return (data || []).map(item => item.profiles).filter(Boolean);
    },
    enabled: !!user?.id,
  });

  const linkAccount = useMutation({
    mutationFn: async (linkedUserId: string) => {
      const { error } = await api
        .from('linked_accounts')
        .insert({ primary_user_id: user?.id, linked_user_id: linkedUserId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['linked-accounts', user?.id] });
    },
  });

  const unlinkAccount = useMutation({
    mutationFn: async (linkedUserId: string) => {
      const { error } = await api
        .from('linked_accounts')
        .delete()
        .eq('primary_user_id', user?.id)
        .eq('linked_user_id', linkedUserId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['linked-accounts', user?.id] });
    },
  });

  return {
    linked,
    linkAccount: (id: string) => linkAccount.mutate(id),
    unlinkAccount: (id: string) => unlinkAccount.mutate(id),
  };
};

export interface LiveRoomChatMessage { id: string; user_id: string; username: string; text: string; created_at: string }
export function useLiveRoomChat(roomId: string | undefined, active: boolean) {
  return useQuery({ queryKey: ['live-room-chat', roomId],
    queryFn: () => roomFetch<LiveRoomChatMessage[]>(`${roomId}/chat`),
    enabled: !!roomId && active, refetchInterval: 2000 });
}
export function useSendLiveRoomChat() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ roomId, text }: { roomId: string; text: string }) =>
    roomFetch(`${roomId}/chat`, { method: 'POST', body: JSON.stringify({ text }) }),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['live-room-chat', v.roomId] }) });
}
