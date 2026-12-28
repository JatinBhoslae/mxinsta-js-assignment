import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export function useGiftsCatalog() {
  return useQuery({
    queryKey: ['gifts-catalog'],
    queryFn: async () => {
      const { data } = await api
        .from('gifts_catalog')
        .select('*')
        .eq('is_active', true)
        .order('price');
      return data ?? [];
    },
  });
}

export function useSendGift() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (args: {
      recipientId: string;
      giftId: string;
      contextType: 'live' | 'reel' | 'post';
      contextId?: string;
    }) => {
      const { data, error } = await api.rpc('purchase_gift', {
        recipient_id: args.recipientId,
        gift_id: args.giftId,
        context_type: args.contextType,
        context_id: args.contextId ?? null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ title: 'Gift sent ✨' });
      qc.invalidateQueries({ queryKey: ['wallet', user?.id] });
    },
    onError: (e: any) =>
      toast({ title: 'Could not send gift', description: e.message, variant: 'destructive' }),
  });
}

export function useGiftsReceived() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['gifts-received', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await api
        .from('gift_transactions')
        .select('*, gifts_catalog(name,icon)')
        .eq('recipient_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      return data ?? [];
    },
    enabled: !!user?.id,
  });
}
