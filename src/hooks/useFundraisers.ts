import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export type Fundraiser = {
  id: string;
  creator_id: string;
  title: string;
  description: string | null;
  goal_amount: number;
  raised_amount: number;
  currency: string;
  status: string;
  deadline: string | null;
  created_at: string;
};

// Fetch active fundraisers for a user.
export function useFundraisers(userId: string | undefined) {
  return useQuery({
    queryKey: ['fundraisers', userId],
    queryFn: async () => {
      if (!userId) return [] as Fundraiser[];
      const { data, error } = await api
        .from('fundraisers')
        .select('*')
        .eq('creator_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Fundraiser[];
    },
    enabled: !!userId,
  });
}

// Create a new fundraiser.
export function useCreateFundraiser() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      title: string;
      description?: string;
      goal_amount: number;
      currency?: string;
      deadline?: string | null;
    }) => {
      if (!user) throw new Error('Sign in to create a fundraiser');
      if (!args.title.trim()) throw new Error('Title is required');
      if (!args.goal_amount || args.goal_amount <= 0) throw new Error('Enter a valid goal amount');
      const { data, error } = await api
        .from('fundraisers')
        .insert({
          creator_id: user.id,
          title: args.title.trim(),
          description: args.description?.trim() || null,
          goal_amount: args.goal_amount,
          currency: args.currency || 'USD',
          status: 'active',
          deadline: args.deadline ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data as Fundraiser;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fundraisers'] });
      toast({ title: 'Fundraiser created!' });
    },
    onError: (e: any) =>
      toast({ title: 'Could not create fundraiser', description: e.message, variant: 'destructive' }),
  });
}

// Donate to a fundraiser: insert donation + update raised_amount.
export function useDonateToFundraiser() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      fundraiserId: string;
      amount: number;
      message?: string;
    }) => {
      if (!user) throw new Error('Sign in to donate');
      if (!args.amount || args.amount <= 0) throw new Error('Enter a valid amount');

      // Insert the donation row.
      const { error: donError } = await api
        .from('fundraiser_donations')
        .insert({
          fundraiser_id: args.fundraiserId,
          donor_id: user.id,
          amount: args.amount,
          message: args.message?.trim() || null,
        });
      if (donError) throw donError;

      // Increment raised_amount on the fundraiser.
      const { data: fr, error: fetchError } = await api
        .from('fundraisers')
        .select('raised_amount')
        .eq('id', args.fundraiserId)
        .maybeSingle();
      if (fetchError) throw fetchError;
      const current = Number(fr?.raised_amount ?? 0);
      const { error: updateError } = await api
        .from('fundraisers')
        .update({ raised_amount: current + args.amount })
        .eq('id', args.fundraiserId);
      if (updateError) throw updateError;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fundraisers'] });
      toast({ title: 'Donation sent! 💚' });
    },
    onError: (e: any) =>
      toast({ title: 'Could not donate', description: e.message, variant: 'destructive' }),
  });
}
