import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';

export type LiveStream = {
  id: string;
  creator_id: string;
  title: string | null;
  status: string;
  started_at: string;
  ended_at: string | null;
  viewers_peak: number;
  replay_url?: string | null;
  profile?: { username: string; display_name: string | null; avatar_url: string | null } | null;
};

// Active lives (for badges + explore)
export function useActiveLives() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['live-streams', 'active'],
    queryFn: async () => {
      const { data: lives, error } = await api
        .from('live_streams')
        .select('*')
        .eq('status', 'live')
        .order('started_at', { ascending: false });
      if (error) throw error;
      if (!lives?.length) return [] as LiveStream[];
      const ids = lives.map((l) => l.creator_id);
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .in('user_id', ids);
      return lives.map((l) => ({
        ...l,
        profile: profiles?.find((p) => p.user_id === l.creator_id) ?? null,
      })) as LiveStream[];
    },
    refetchInterval: 30000,
  });

  // Realtime discovery: the server fans every live_streams INSERT/UPDATE out
  // to per-stream channels 'live-streams-<id>'. Discovery doesn't know the
  // ids up front, so each mounted hook opens one WS whose channel name
  // matches the fan-out prefix and refetches the list on any event. The
  // 30s poll above stays as the fallback baseline.
  useLiveStreamsRealtime(query.data, () => {
    qc.invalidateQueries({ queryKey: ['live-streams'] });
  });

  return query;
}

/**
 * Realtime bridge for live_streams discovery (internal helper of useActiveLives).
 *
 * Mechanics:
 * - One WS channel per currently-known active live id (`live-streams-<id>`),
 *   matching the server's REALTIME_CHANNELS fan-out (live_streams →
 *   `live-streams-${row.id}`, event '*').
 * - Because a NEW live's channel name embeds its not-yet-known id, the very
 *   first INSERT can't be received on a pre-subscribed channel. That gap is
 *   covered by: (a) the 30s poll, (b) `useStartLive`/`useEndLive`
 *   invalidating ['live-streams'] locally, and (c) any OTHER stream's
 *   UPDATE event (viewer peaks, statuses) which fires this callback and
 *   refetches the whole list.
 * - Handler filter: table 'live_streams' + channel-prefix check done here
 *   (client.ts TABLE_CHANNEL_PREFIXES stays untouched; a handler without a
 *   known table filter would pass the shim's prefix gate anyway).
 * - Teardown: every channel is removed when ids change or on unmount.
 */
function useLiveStreamsRealtime(currentLives: LiveStream[] | undefined, onChange: () => void) {
  const idKey = (currentLives ?? []).map((l) => l.id).join(',');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const ids = idKey ? idKey.split(',') : [];
    if (!ids.length) return; // nothing known yet — poll + local mutations cover the gap
    const channels = ids.map((id) =>
      api
        .channel(`live-streams-${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'live_streams' }, () => {
          onChangeRef.current();
        })
        .subscribe()
    );
    return () => {
      for (const ch of channels) api.removeChannel(ch);
    };
  }, [idKey]);
}

export function useLiveStream(id: string | undefined) {
  return useQuery({
    queryKey: ['live-stream', id],
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await api.from('live_streams').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: profile } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url')
        .eq('user_id', data.creator_id)
        .maybeSingle();
      return { ...data, profile } as LiveStream;
    },
    enabled: !!id,
    // Poll to ensure viewers leave Agora when the host ends the live.
    refetchInterval: 3000,
  });
}

// Live host's own live (in-progress)
export function useMyActiveLive() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['live-stream', 'mine', user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await api
        .from('live_streams')
        .select('*')
        .eq('creator_id', user.id)
        .eq('status', 'live')
        .maybeSingle();
      return data as LiveStream | null;
    },
    enabled: !!user,
  });
}

export function useStartLive() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => {
      if (!user) throw new Error('Not signed in');
      const { data, error } = await api
        .from('live_streams')
        .insert({ creator_id: user.id, title: title || null, status: 'live' })
        .select()
        .single();
      if (error) throw error;
      return data as LiveStream;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['live-streams'] });
      qc.invalidateQueries({ queryKey: ['live-stream'] });
    },
    onError: (e: any) => toast({ title: 'Could not start live', description: e.message, variant: 'destructive' }),
  });
}

export function useEndLive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, peak, replayPath }: { id: string; peak: number; replayPath?: string | null }) => {
      const update: any = {
        status: 'ended',
        ended_at: new Date().toISOString(),
        viewers_peak: peak,
      };
      if (replayPath) update.replay_url = replayPath;
      const { error } = await api.from('live_streams').update(update).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['live-streams'] });
      qc.invalidateQueries({ queryKey: ['live-stream'] });
    },
  });
}

// Upload a recorded live replay blob to storage. Returns the storage path.
export async function uploadLiveReplay(userId: string, liveId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${liveId}.webm`;
  const { error } = await api.storage.from('live-replays').upload(path, blob, {
    contentType: blob.type || 'video/webm',
    upsert: true,
  });
  if (error) throw error;
  return path;
}

/**
 * Resolve a playable URL for a stored replay.
 *
 * `live_streams.replay_url` is auto-signed by the API on read
 * (SIGNED_URL_COLUMNS → live-replays), so it usually arrives as a full signed
 * URL. Re-signing that value would POST it as a storage key and produce a
 * garbage path, so pass signed/public URLs straight through and only sign a
 * bare object key.
 */
export async function getReplaySignedUrl(path: string): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//i.test(path) || path.includes('/storage/v1/object/')) return path;
  const { data } = await api.storage.from('live-replays').createSignedUrl(path, 60 * 60 * 24 * 7);
  return data?.signedUrl ?? null;
}

// Moderation: delete a chat message + ban / unban users from a live's chat.
export function useDeleteLiveMessage() {
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from('live_chat_messages').delete().eq('id', id);
      if (error) throw error;
    },
    onError: (e: any) => {
      // Demo mode blocks deletes at the DB level (demo_guard_no_delete
      // triggers) and the API surfaces it as a 400. Show the server's own
      // message instead of failing silently.
      const msg: string = e?.message ?? 'Unknown error';
      if (/demo mode/i.test(msg)) {
        toast({ title: 'Demo mode', description: DEMO_DELETE_MESSAGE, variant: 'destructive' });
      } else {
        toast({ title: 'Delete failed', description: msg, variant: 'destructive' });
      }
    },
  });
}

export function useLiveBans(liveId: string | undefined) {
  const [banned, setBanned] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!liveId) return;
    let mounted = true;
    const load = async () => {
      const { data } = await api.from('live_chat_bans').select('user_id').eq('live_id', liveId);
      if (!mounted) return;
      setBanned(new Set((data ?? []).map((r: any) => r.user_id)));
    };
    load();

    const channel = api
      .channel(`live-bans-${liveId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_chat_bans', filter: `live_id=eq.${liveId}` },
        (payload) => {
          setBanned((prev) => {
            const next = new Set(prev);
            if (payload.eventType === 'INSERT') next.add((payload.new as any).user_id);
            if (payload.eventType === 'DELETE') next.delete((payload.old as any).user_id);
            return next;
          });
        }
      )
      .subscribe();
    return () => {
      mounted = false;
      api.removeChannel(channel);
    };
  }, [liveId]);

  return banned;
}

export function useBanFromLive() {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ liveId, userId }: { liveId: string; userId: string }) => {
      if (!user) throw new Error('Not signed in');
      const { error } = await api
        .from('live_chat_bans')
        .insert({ live_id: liveId, user_id: userId, banned_by: user.id });
      if (error) throw error;
    },
    onError: (e: any) => toast({ title: 'Ban failed', description: e.message, variant: 'destructive' }),
  });
}

export function useUnbanFromLive() {
  return useMutation({
    mutationFn: async ({ liveId, userId }: { liveId: string; userId: string }) => {
      const { error } = await api
        .from('live_chat_bans')
        .delete()
        .eq('live_id', liveId)
        .eq('user_id', userId);
      if (error) throw error;
    },
    onError: (e: any) => toast({ title: 'Unban failed', description: e.message, variant: 'destructive' }),
  });
}

// Live chat
export type LiveChatMessage = {
  id: string;
  live_id: string;
  user_id: string;
  text: string;
  created_at: string;
  message_type?: 'chat' | 'like';
  profile?: { username: string; avatar_url: string | null } | null;
};

// Floating like event consumed by LiveViewer (item #8).
export type LiveLikeEvent = {
  id: string;
  user_id: string;
  created_at: string;
};

export function useLiveChat(liveId: string | undefined) {
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);

  useEffect(() => {
    if (!liveId) return;
    let mounted = true;

    const load = async () => {
      const { data } = await api
        .from('live_chat_messages')
        .select('*')
        .eq('live_id', liveId)
        .or('message_type.is.null,message_type.eq.chat')
        .order('created_at', { ascending: true })
        .limit(200);
      if (!mounted || !data) return;
      const ids = Array.from(new Set(data.map((m) => m.user_id)));
      const { data: profiles } = ids.length
        ? await api.from('profiles').select('user_id, username, avatar_url').in('user_id', ids)
        : { data: [] as any[] };
      setMessages(
        data.map((m) => ({
          ...m,
          profile: profiles?.find((p: any) => p.user_id === m.user_id) ?? null,
        })) as LiveChatMessage[]
      );
    };
    load();

    const channel = api
      .channel(`live-chat-${liveId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'live_chat_messages', filter: `live_id=eq.${liveId}` },
        async (payload) => {
          const m = payload.new as LiveChatMessage;
          // Like rows drive floating hearts, not the visible chat list.
          if (m.message_type === 'like') return;
          const { data: p } = await api
            .from('profiles')
            .select('user_id, username, avatar_url')
            .eq('user_id', m.user_id)
            .maybeSingle();
          setMessages((prev) => [...prev, { ...m, profile: p as any }]);
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      api.removeChannel(channel);
    };
  }, [liveId]);

  return messages;
}

/**
 * Realtime floating-like events for a live stream (item #8).
 * Emits every incoming live_chat_messages row with message_type='like'.
 * Falls back to polling-safe: only listens for new inserts.
 */
export function useLiveLikes(
  liveId: string | undefined,
  onLike: (event: LiveLikeEvent) => void
) {
  useEffect(() => {
    if (!liveId) return;

    const channel = api
      .channel(`live-likes-${liveId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_chat_messages',
          filter: `live_id=eq.${liveId}`,
        },
        (payload) => {
          const m = payload.new as LiveChatMessage;
          if (m.message_type !== 'like') return;
          onLike({ id: m.id, user_id: m.user_id, created_at: m.created_at });
        }
      )
      .subscribe();

    return () => {
      api.removeChannel(channel);
    };
  }, [liveId, onLike]);
}

export function useSendLiveChat() {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ liveId, text }: { liveId: string; text: string }) => {
      if (!user) throw new Error('Sign in to chat');
      const trimmed = text.trim().slice(0, 500);
      if (!trimmed) return;
      const { error } = await api
        .from('live_chat_messages')
        .insert({ live_id: liveId, user_id: user.id, text: trimmed });
      if (error) throw error;
    },
    onError: (e: any) => toast({ title: 'Message failed', description: e.message, variant: 'destructive' }),
  });
}

/**
 * Persist a live "like" event (item #8). Reuses the live chat realtime
 * channel with message_type='like' — the established insert pattern for
 * live streams — so viewers' floating hearts propagate to everyone.
 */
export function useSendLiveLike() {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ liveId }: { liveId: string }) => {
      if (!user) throw new Error('Sign in to like');
      const { error } = await api
        .from('live_chat_messages')
        .insert({ live_id: liveId, user_id: user.id, text: '❤️', message_type: 'like' });
      if (error) throw error;
    },
    // Likes are fire-and-forget; do not toast on failure (spammy).
  });
}

// Presence-based viewer count
export function useLivePresence(liveId: string | undefined, excludeUserId?: string) {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    setCount(0);
    if (!liveId) return;
    const key = user?.id ?? `guest-${Math.random().toString(36).slice(2)}`;
    const channel = api.channel(`live-presence-${liveId}`, {
      config: { presence: { key } },
    });
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setCount(Object.keys(state).filter((key) => key !== excludeUserId).length);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ at: new Date().toISOString() });
        }
      });
    return () => {
      api.removeChannel(channel);
    };
  }, [liveId, user?.id, excludeUserId]);

  return count;
}

// Live products
export function useLiveProducts(liveId: string | undefined) {
  return useQuery({
    queryKey: ['live-products', liveId],
    queryFn: async () => {
      if (!liveId) return [];
      const { data: lp, error } = await api
        .from('live_products')
        .select('*')
        .eq('live_id', liveId)
        .order('position');
      if (error) throw error;
      if (!lp?.length) return [];
      const pids = lp.map((x) => x.product_id);
      const { data: products } = await api.from('products').select('*').in('id', pids);
      const { data: images } = await api.from('product_images').select('*').in('product_id', pids);
      return lp.map((row) => {
        const product = products?.find((p) => p.id === row.product_id);
        const image = images?.find((i) => i.product_id === row.product_id);
        return { ...row, product, image_url: image?.image_url ?? null };
      });
    },
    enabled: !!liveId,
  });
}

export function useAttachLiveProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ liveId, productId, position }: { liveId: string; productId: string; position: number }) => {
      const { error } = await api
        .from('live_products')
        .insert({ live_id: liveId, product_id: productId, position });
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['live-products', v.liveId] }),
  });
}

export function useDetachLiveProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, liveId }: { id: string; liveId: string }) => {
      const { error } = await api.from('live_products').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['live-products', v.liveId] }),
  });
}
