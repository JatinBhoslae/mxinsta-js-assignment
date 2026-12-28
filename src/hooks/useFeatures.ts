import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';

const API = import.meta.env.VITE_API_URL || '';

function authHeaders(extra?: HeadersInit): Record<string, string> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra as Record<string, string> | undefined),
  };
}

async function parseJsonSafe(res: Response): Promise<any> {
  const ctype = res.headers.get('content-type') || '';
  if (!ctype.includes('application/json')) {
    throw new Error(`Request failed: ${res.status}`);
  }
  return res.json();
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    const body = await parseJsonSafe(res).catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  return parseJsonSafe(res) as Promise<T>;
}

// ---------------------------------------------------------------------------
// Broadcast Channels
// ---------------------------------------------------------------------------

export interface BroadcastChannel {
  id: string;
  owner_id: string;
  name: string;
  description?: string | null;
  avatar_url?: string | null;
  invite_link_code?: string | null;
  member_count: number;
  my_role?: 'owner' | 'member' | null;
  created_at: string;
  updated_at: string;
  members?: BroadcastMember[];
  owner_username?: string;
  owner_display_name?: string;
  owner_avatar_url?: string | null;
}

export interface BroadcastMember {
  user_id: string;
  role: 'owner' | 'member';
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  joined_at: string;
}

export interface BroadcastMessage {
  id: string;
  channel_id: string;
  sender_id: string;
  text?: string | null;
  message_type: 'text' | 'image' | 'video' | 'voice' | 'poll' | 'link';
  media_url?: string | null;
  poll?: { question: string; options: string[] } | null;
  link_url?: string | null;
  created_at: string;
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
  is_verified?: boolean;
}

export function useMyChannels() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['broadcast-channels', user?.id],
    queryFn: () => api<BroadcastChannel[]>('/broadcast-channels'),
    enabled: !!user?.id,
  });
}

export function useDiscoverChannels() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['broadcast-channels-discover', user?.id],
    queryFn: () => api<BroadcastChannel[]>('/broadcast-channels/discover'),
    enabled: !!user?.id,
  });
}

export function useChannel(channelId: string | null) {
  return useQuery({
    queryKey: ['broadcast-channel', channelId],
    queryFn: () => api<BroadcastChannel>(`/broadcast-channels/${channelId}`),
    enabled: !!channelId,
  });
}

export function useCreateChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { name: string; description?: string; avatar_url?: string }) =>
      api<BroadcastChannel>('/broadcast-channels', { method: 'POST', body: JSON.stringify(args) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-channels'] });
      qc.invalidateQueries({ queryKey: ['broadcast-channels-discover'] });
    },
  });
}

export function useJoinChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api<{ ok: boolean }>(`/broadcast-channels/${channelId}/join`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-channels'] });
      qc.invalidateQueries({ queryKey: ['broadcast-channels-discover'] });
    },
  });
}

export function useLeaveChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api<{ ok: boolean }>(`/broadcast-channels/${channelId}/join`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-channels'] });
    },
  });
}

export function useDeleteChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api<{ ok: boolean }>(`/broadcast-channels/${channelId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-channels'] });
    },
  });
}

export function useChannelMessages(channelId: string | null) {
  return useQuery({
    queryKey: ['broadcast-messages', channelId],
    queryFn: () => api<BroadcastMessage[]>(`/broadcast-channels/${channelId}/messages`),
    enabled: !!channelId,
    refetchInterval: 15000,
  });
}

export function useSendChannelMessage(channelId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { text?: string; message_type?: string; media_url?: string; poll?: { question: string; options: string[] }; link_url?: string }) =>
      api<BroadcastMessage>(`/broadcast-channels/${channelId}/messages`, { method: 'POST', body: JSON.stringify(args) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-messages', channelId] });
    },
  });
}

export function useReactToBroadcast() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { messageId: string; emoji: string }) =>
      api<{ ok: boolean; reacted: boolean }>(`/broadcast-messages/${args.messageId}/react`, { method: 'POST', body: JSON.stringify({ emoji: args.emoji }) }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['broadcast-messages'] });
    },
  });
}

export function useVoteBroadcastPoll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { messageId: string; optionIndex: number }) =>
      api<{ ok: boolean; tally: { option_index: number; votes: number }[] }>(`/broadcast-messages/${args.messageId}/vote`, { method: 'POST', body: JSON.stringify({ option_index: args.optionIndex }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['broadcast-messages'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Restrict
// ---------------------------------------------------------------------------

export function useRestrictedAccounts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['restricted-accounts', user?.id],
    queryFn: () => api<{ user_id: string; username: string; display_name: string; avatar_url: string | null; created_at: string }[]>('/users/restricted'),
    enabled: !!user?.id,
  });
}

export function useRestrictUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api<{ ok: boolean }>(`/users/${userId}/restrict`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['restricted-accounts'] }),
  });
}

export function useUnrestrictUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api<{ ok: boolean }>(`/users/${userId}/restrict`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['restricted-accounts'] }),
  });
}

// ---------------------------------------------------------------------------
// View-once media
// ---------------------------------------------------------------------------

export function useMarkMessageViewed() {
  return useMutation({
    mutationFn: (messageId: string) =>
      api<{ ok: boolean; media_available: boolean }>(`/messages/${messageId}/view`, { method: 'POST' }),
  });
}

// ---------------------------------------------------------------------------
// Media kit / Professional dashboard
// ---------------------------------------------------------------------------

export interface MediaKit {
  id: string;
  user_id: string;
  headline?: string | null;
  categories: string[];
  audience_gender_split: Record<string, number>;
  audience_top_locations: string[];
  audience_age_ranges: Record<string, any>;
  avg_likes: number;
  avg_comments: number;
  avg_reach: number;
  engagement_rate: number;
  starting_rate?: number | null;
  contact_email?: string | null;
  is_public: boolean;
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
  is_verified?: boolean;
  bio?: string;
  followers_count?: number;
}

const emptyMediaKit = (userId: string): MediaKit => ({
  id: '',
  user_id: userId,
  headline: null,
  categories: [],
  audience_gender_split: {},
  audience_top_locations: [],
  audience_age_ranges: {},
  avg_likes: 0,
  avg_comments: 0,
  avg_reach: 0,
  engagement_rate: 0,
  starting_rate: null,
  contact_email: null,
  is_public: false,
});

const normalizeMediaKit = (raw: Partial<MediaKit> | null | undefined, userId: string): MediaKit => {
  const base = emptyMediaKit(userId);
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    user_id: raw.user_id || userId,
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    avg_likes: Number(raw.avg_likes) || 0,
    avg_comments: Number(raw.avg_comments) || 0,
    avg_reach: Number(raw.avg_reach) || 0,
    engagement_rate: Number(raw.engagement_rate) || 0,
    is_public: !!raw.is_public,
  };
};

async function fetchMyMediaKit(userId: string): Promise<MediaKit> {
  try {
    const kit = await api<MediaKit>('/media-kit');
    return normalizeMediaKit(kit, userId);
  } catch {
    try {
      const res = await fetch(`${API}/data/media_kits?select=*&user_id=eq.${encodeURIComponent(userId)}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const rows = await parseJsonSafe(res);
        if (Array.isArray(rows) && rows[0]) return normalizeMediaKit(rows[0], userId);
      }
    } catch {
      // Live API may not expose media-kit yet; keep the editor usable.
    }
    return emptyMediaKit(userId);
  }
}

export function useMyMediaKit() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['media-kit', user?.id],
    queryFn: () => fetchMyMediaKit(user!.id),
    enabled: !!user?.id,
    retry: 1,
  });
}

export function useUpdateMediaKit() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (patch: Partial<MediaKit>) => {
      try {
        return normalizeMediaKit(
          await api<MediaKit>('/media-kit', { method: 'PATCH', body: JSON.stringify(patch) }),
          user?.id || '',
        );
      } catch (primaryError) {
        if (!user?.id) throw primaryError;
        const existing = await fetch(`${API}/data/media_kits?select=id&user_id=eq.${encodeURIComponent(user.id)}`, {
          headers: authHeaders(),
        });
        if (!existing.ok) throw primaryError;
        const rows = await parseJsonSafe(existing).catch(() => []);
        if (Array.isArray(rows) && rows[0]?.id) {
          const res = await fetch(`${API}/data/media_kits?id=eq.${encodeURIComponent(rows[0].id)}`, {
            method: 'PATCH',
            headers: authHeaders(),
            body: JSON.stringify(patch),
          });
          if (!res.ok) throw primaryError;
          const updated = await parseJsonSafe(res);
          return normalizeMediaKit(Array.isArray(updated) ? updated[0] : updated, user.id);
        }
        const created = await fetch(`${API}/data/media_kits`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ user_id: user.id, ...patch }),
        });
        if (!created.ok) throw primaryError;
        return normalizeMediaKit(await parseJsonSafe(created), user.id);
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['media-kit'] }),
  });
}

export function usePublicMediaKit(userId: string | null) {
  return useQuery({
    queryKey: ['media-kit-public', userId],
    queryFn: () => api<MediaKit>(`/users/${userId}/media-kit`),
    enabled: !!userId,
  });
}

// ---------------------------------------------------------------------------
// Branded content
// ---------------------------------------------------------------------------

export interface BrandedContentTag {
  id: string;
  status: string;
  brand_username: string;
  brand_display_name: string;
  brand_avatar_url: string | null;
  brand_is_verified: boolean;
}

export function useBrandedContent(args: { post_id?: string; reel_id?: string }) {
  const q = new URLSearchParams();
  if (args.post_id) q.set('post_id', args.post_id);
  if (args.reel_id) q.set('reel_id', args.reel_id);
  return useQuery({
    queryKey: ['branded-content', args.post_id, args.reel_id],
    queryFn: () => api<BrandedContentTag[]>(`/branded-content?${q}`),
    enabled: !!(args.post_id || args.reel_id),
  });
}

export function useTagBrandedContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { post_id?: string; reel_id?: string; brand_profile_id: string }) =>
      api<BrandedContentTag>('/branded-content', { method: 'POST', body: JSON.stringify(args) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['branded-content'] }),
  });
}

// ---------------------------------------------------------------------------
// Trial reels
// ---------------------------------------------------------------------------

export interface TrialReel {
  id: string;
  caption?: string;
  media_url: string;
  trial_group_size?: number | null;
  trial_likes: number;
  trial_comments: number;
  trial_follows: number;
  created_at: string;
}

export function useTrialReels() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['trial-reels', user?.id],
    queryFn: () => api<TrialReel[]>('/reels/trials'),
    enabled: !!user?.id,
  });
}

export function usePublishTrialReel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reelId: string) => api<TrialReel>(`/reels/${reelId}/trial`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trial-reels'] }),
  });
}

// ---------------------------------------------------------------------------
// Translate
// ---------------------------------------------------------------------------

export async function translateText(text: string, target = 'en'): Promise<string> {
  const res = await api<{ translated: string }>('/translate', { method: 'POST', body: JSON.stringify({ text, target }) });
  return res.translated;
}
