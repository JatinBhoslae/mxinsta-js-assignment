import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export function useMyVerifiedSub() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['sub-verified', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await api
        .from('subscriptions')
        .select('*')
        .eq('subscriber_id', user.id)
        .eq('tier', 'verified')
        .maybeSingle();
      return data;
    },
    enabled: !!user?.id,
  });
}

export function useSubscribeVerified() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.rpc('subscribe_verified');
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Verified Badge active', description: 'You now have a verified badge for 30 days.' });
      qc.invalidateQueries({ queryKey: ['sub-verified', user?.id] });
      qc.invalidateQueries({ queryKey: ['wallet', user?.id] });
      qc.invalidateQueries({ queryKey: ['profile', user?.id] });
    },
    onError: (e: any) => toast({ title: 'Subscription failed', description: e.message, variant: 'destructive' }),
  });
}

export function useCreatorTiers(creatorId?: string) {
  return useQuery({
    queryKey: ['creator-tiers', creatorId],
    queryFn: async () => {
      if (!creatorId) return [];
      const { data } = await api
        .from('subscription_tiers')
        .select('*')
        .eq('creator_id', creatorId)
        .order('price');
      return data ?? [];
    },
    enabled: !!creatorId,
  });
}

export function useUpsertTier() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (tier: { id?: string; name: string; price: number; perks: string[]; is_active?: boolean }) => {
      const payload: any = {
        creator_id: user!.id,
        name: tier.name,
        price: tier.price,
        perks: tier.perks,
        is_active: tier.is_active ?? true,
      };
      if (tier.id) payload.id = tier.id;
      const { error } = await api.from('subscription_tiers').upsert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Tier saved' });
      qc.invalidateQueries({ queryKey: ['creator-tiers', user?.id] });
    },
    onError: (e: any) => toast({ title: 'Save failed', description: e.message, variant: 'destructive' }),
  });
}

export function useSubscribeToCreator() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ creatorId, tierId }: { creatorId: string; tierId: string }) => {
      const { data, error } = await api.rpc('subscribe_to_creator', {
        creator_id: creatorId,
        tier_id: tierId,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Subscribed' });
      qc.invalidateQueries({ queryKey: ['wallet', user?.id] });
      qc.invalidateQueries({ queryKey: ['my-subs', user?.id] });
    },
    onError: (e: any) => toast({ title: 'Subscribe failed', description: e.message, variant: 'destructive' }),
  });
}

export function useMySubscriptions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-subs', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await api
        .from('subscriptions')
        .select('*')
        .eq('subscriber_id', user.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
    enabled: !!user?.id,
  });
}
