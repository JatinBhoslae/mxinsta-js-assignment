import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export interface Promotion {
  id: string;
  user_id: string;
  post_id: string | null;
  reel_id: string | null;
  name: string;
  status: string;
  budget: number;
  spent: number;
  daily_budget: number | null;
  start_date: string | null;
  end_date: string | null;
  target_audience: Record<string, any>;
  impressions: number;
  clicks: number;
  reach: number;
  created_at: string;
  updated_at: string;
}

export const usePromotions = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['promotions', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await api
        .from('promotions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Promotion[];
    },
    enabled: !!user?.id,
  });
};

export const useCreatePromotion = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (promotion: Omit<Partial<Promotion>, 'user_id' | 'id'> & { name: string }) => {
      if (!user?.id) throw new Error('Not authenticated');
      
      const { data, error } = await api
        .from('promotions')
        .insert([{
          name: promotion.name,
          user_id: user.id,
          post_id: promotion.post_id || null,
          reel_id: promotion.reel_id || null,
          status: promotion.status || 'draft',
          budget: promotion.budget || 0,
          daily_budget: promotion.daily_budget || null,
          start_date: promotion.start_date || null,
          end_date: promotion.end_date || null,
          target_audience: promotion.target_audience || {},
        }])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast({
        title: 'Promotion created',
        description: 'Your promotion is now active.',
      });
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: 'Failed to create promotion.',
        variant: 'destructive',
      });
    },
  });
};

export const useUpdatePromotion = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string } & Partial<Promotion>) => {
      const { data, error } = await api
        .from('promotions')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast({ title: 'Promotion updated' });
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: 'Failed to update promotion.',
        variant: 'destructive',
      });
    },
  });
};

export const useDeletePromotion = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api
        .from('promotions')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      toast({ title: 'Promotion deleted' });
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: 'Failed to delete promotion.',
        variant: 'destructive',
      });
    },
  });
};
