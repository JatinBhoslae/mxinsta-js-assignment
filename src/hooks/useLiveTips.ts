import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export type LiveTip = {
  id: string;
  live_id: string;
  sender_id: string;
  amount: number;
  message: string | null;
  created_at: string;
  sender?: { username: string | null } | null;
};

// Fetch tips for a live stream, ordered by created_at desc.
export function useLiveTips(liveId: string | undefined) {
  return useQuery({
    queryKey: ['live-tips', liveId],
    queryFn: async () => {
      if (!liveId) return [] as LiveTip[];
      const { data, error } = await api
        .from('live_tips')
        .select('*')
        .eq('live_id', liveId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const rows = (data ?? []) as LiveTip[];
      // Attach sender usernames for the viewer ticker (same pattern as
      // useLiveChat's profile enrichment).
      const ids = Array.from(new Set(rows.map((r) => r.sender_id)));
      const senderMap = new Map<string, string>();
      if (ids.length) {
        const { data: profiles } = await api
          .from('profiles')
          .select('user_id, username')
          .in('user_id', ids);
        for (const p of (profiles ?? []) as { user_id: string; username: string }[]) {
          senderMap.set(p.user_id, p.username);
        }
      }
      return rows.map((r) => ({
        ...r,
        sender: { username: senderMap.get(r.sender_id) ?? null },
      }));
    },
    enabled: !!liveId,
  });
}

// Sum of all tips for a live stream.
export function useTotalTips(liveId: string | undefined) {
  return useQuery({
    queryKey: ['live-tips-total', liveId],
    queryFn: async () => {
      if (!liveId) return 0;
      const { data, error } = await api
        .from('live_tips')
        .select('amount')
        .eq('live_id', liveId);
      if (error) throw error;
      return (data ?? []).reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
    },
    enabled: !!liveId,
  });
}

// Insert a new tip into live_tips.
export function useSendTip() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      liveId: string;
      amount: number;
      message?: string;
    }) => {
      if (!user) throw new Error('Sign in to send a tip');
      if (!args.amount || args.amount <= 0) throw new Error('Enter a valid amount');
      const { data, error } = await api
        .from('live_tips')
        .insert({
          live_id: args.liveId,
          sender_id: user.id,
          amount: args.amount,
          message: args.message?.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;
      return data as LiveTip;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['live-tips', v.liveId] });
      qc.invalidateQueries({ queryKey: ['live-tips-total', v.liveId] });
      toast({ title: 'Tip sent! 🎁' });
    },
    onError: (e: any) =>
      toast({ title: 'Could not send tip', description: e.message, variant: 'destructive' }),
  });
}
