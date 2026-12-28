import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

/**
 * Web payouts hook — mirrors the mobile usePayouts hook
 * (mxinsta-app/src/hooks/usePayouts.ts) against the same `payouts` table:
 *   id, user_id, amount, method_type, status, created_at, updated_at
 * with status restricted to the DB CHECK set:
 *   pending | processing | paid | failed | cancelled  (NOT 'approved').
 *
 * Writes go through the generic /data/payouts endpoint, which is RLS-scoped
 * (owner column forced server-side to the caller) — same path the mobile app
 * uses.
 */

export const PAYOUT_STATUSES = ['pending', 'processing', 'paid', 'failed', 'cancelled'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export interface PayoutRow {
  id: string;
  user_id: string;
  amount: string | number;
  method_type: string | null;
  status: string;
  created_at: string;
  updated_at?: string;
}

export function usePayouts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['payouts', user?.id],
    queryFn: async () => {
      if (!user?.id) return [] as PayoutRow[];
      const { data, error } = await api
        .from('payouts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as PayoutRow[];
    },
    enabled: !!user?.id,
  });
}

export function useRequestPayout() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ amount, method }: { amount: number; method?: string }) => {
      if (!user?.id) throw new Error('Not signed in');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount greater than 0');
      const { data, error } = await api
        .from('payouts')
        .insert({
          user_id: user.id,
          amount: Math.round(amount * 100) / 100,
          method_type: method ?? null,
          status: 'pending',
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Payout requested', description: 'Your payout request was submitted for review.' });
      qc.invalidateQueries({ queryKey: ['payouts', user?.id] });
    },
    onError: (e: any) =>
      toast({ title: 'Payout request failed', description: e?.message ?? 'Please try again.', variant: 'destructive' }),
  });
}

export function useKycSubmission() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['kyc', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await api.from('kyc').select('*').eq('user_id', user.id).maybeSingle();
      return data ?? null;
    },
    enabled: !!user?.id,
  });
}

export function useSubmitKyc() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: { full_name: string; country: string; document_url: string }) => {
      if (!user?.id) throw new Error('Not signed in');
      const { data, error } = await api
        .from('kyc')
        .insert({ user_id: user.id, ...payload, status: 'pending' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'KYC submitted', description: 'Your identity verification details were submitted for review.' });
      qc.invalidateQueries({ queryKey: ['kyc', user?.id] });
    },
    onError: (e: any) =>
      toast({ title: 'KYC submission failed', description: e?.message ?? 'Please try again.', variant: 'destructive' }),
  });
}