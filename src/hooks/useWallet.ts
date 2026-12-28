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

export async function paymentRequest(path: string, method = 'GET', body?: unknown) {
  const { data: { session } } = await api.auth.getSession();
  if (!session?.access_token) throw new Error('Please sign in again');
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
  const res = await fetch(`${base}/payments${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Payment request failed (${res.status})`);
  return data;
}

export type StripePaymentSummary = {
  id: string;
  provider: string;
  amount: string | number;
  currency: string;
  status: 'pending' | 'succeeded' | 'failed' | 'cancelled';
  created_at: string;
  failure_reason: string | null;
  has_session: boolean;
};

export function usePaymentHistory() {
  const { user } = useAuth();
  return useQuery<StripePaymentSummary[]>({
    queryKey: ['payment-history', user?.id],
    queryFn: () => paymentRequest('/history'),
    enabled: !!user?.id,
    refetchInterval: 5000,
  });
}

export function useTopUp() {
  return useMutation({
    mutationFn: async (amount: number) => {
      const data = await paymentRequest('/topup', 'POST', { amount });
      const url = new URL(data.intent.checkout_url);
      if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('Invalid Stripe Checkout URL');
      return url.href;
    },
    onSuccess: (url) => window.location.assign(url),
    onError: (e: Error) => toast({ title: 'Top-up failed', description: e.message, variant: 'destructive' }),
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
