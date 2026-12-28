import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export type VerificationRequestInput = {
  full_name: string;
  known_as?: string;
  category: string;
  country?: string;
  links: string[];
  notes?: string;
};

export const useMyVerificationRequest = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-verification', user?.id ?? 'anon'],
    queryFn: async () => {
      const { data, error } = await api
        .from('verification_requests')
        .select('*')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });
};

export const useSubmitVerificationRequest = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (input: VerificationRequestInput) => {
      if (!user?.id) throw new Error('Sign in required');
      const { error } = await api.from('verification_requests').insert({
        user_id: user.id,
        status: 'pending',
        full_name: input.full_name,
        known_as: input.known_as || null,
        category: input.category,
        country: input.country || null,
        links: input.links,
        notes: input.notes || null,
      });
      if (error) throw error;
      await api.from('profiles').update({ verification_status: 'pending' }).eq('user_id', user.id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-verification'] });
      qc.invalidateQueries({ queryKey: ['profile'] });
      toast({ title: 'Request submitted', description: 'Our review team will get back to you.' });
    },
    onError: (e: any) => toast({ title: 'Submission failed', description: e.message, variant: 'destructive' }),
  });
};
