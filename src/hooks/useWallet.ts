import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export function useWallet() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['wallet', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      // No upsert: the API auto-creates the wallet via ensure_wallet() inside
      // every revenue RPC. An upsert here would throw duplicate key errors.
      const { data } = await api.from('wallets').select('*').eq('user_id', user.id).maybeSingle();
      return data;
    },
    enabled: !!user?.id,
  });
}

export function useWalletTransactions(limit = 50) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['wallet-txns', user?.id, limit],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await api
        .from('wallet_transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(limit);
      return data ?? [];
    },
    enabled: !!user?.id,
  });
}

export function useTopUp() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (amount: number) => {
      const { data, error } = await api.rpc('wallet_topup', { amount });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Wallet topped up' });
      qc.invalidateQueries({ queryKey: ['wallet', user?.id] });
      qc.invalidateQueries({ queryKey: ['wallet-txns', user?.id] });
    },
    onError: (e: any) => toast({ title: 'Top-up failed', description: e.message, variant: 'destructive' }),
  });
}

export function useCreatorEarnings(creatorId?: string) {
  const { user } = useAuth();
  const id = creatorId ?? user?.id;
  return useQuery({
    queryKey: ['creator-earnings', id],
    queryFn: async () => {
      if (!id) return [];
      const { data } = await api
        .from('creator_earnings')
        .select('*')
        .eq('creator_id', id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
    enabled: !!id,
  });
}
