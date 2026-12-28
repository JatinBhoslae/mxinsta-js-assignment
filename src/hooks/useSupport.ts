import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export const useHelpArticles = (locale = 'en') =>
  useQuery({
    queryKey: ['help-articles', locale],
    queryFn: async () => {
      const { data, error } = await api
        .from('help_articles')
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 300_000,
  });

export const useMyTickets = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-tickets', user?.id ?? 'anon'],
    queryFn: async () => {
      const { data, error } = await api
        .from('support_tickets')
        .select('*')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user?.id,
  });
};

export const useTicketMessages = (ticketId?: string) =>
  useQuery({
    queryKey: ['ticket-messages', ticketId ?? 'none'],
    queryFn: async () => {
      const { data, error } = await api
        .from('support_ticket_messages')
        .select('*')
        .eq('ticket_id', ticketId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!ticketId,
  });

export const useSupportMutations = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();

  const createTicket = useMutation({
    mutationFn: async (input: { subject: string; body: string; category: string; priority?: string }) => {
      if (!user?.id) throw new Error('Sign in required');
      const { data, error } = await api
        .from('support_tickets')
        .insert({
          user_id: user.id,
          subject: input.subject,
          body: input.body,
          category: input.category,
          priority: input.priority ?? 'normal',
          status: 'open',
        })
        .select('id')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-tickets'] });
      toast({ title: 'Ticket created', description: 'Support will reply here shortly.' });
    },
    onError: (e: any) => toast({ title: 'Could not create ticket', description: e.message, variant: 'destructive' }),
  });

  const sendMessage = useMutation({
    mutationFn: async ({ ticketId, body }: { ticketId: string; body: string }) => {
      if (!user?.id) throw new Error('Sign in required');
      const { error } = await api
        .from('support_ticket_messages')
        .insert({ ticket_id: ticketId, author_id: user.id, body, is_staff: false });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['ticket-messages', v.ticketId] });
    },
    onError: (e: any) => toast({ title: 'Message failed', description: e.message, variant: 'destructive' }),
  });

  return { createTicket, sendMessage };
};
