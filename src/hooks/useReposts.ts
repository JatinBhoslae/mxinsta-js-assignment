import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export const useRepost = (postId: string) => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data } = useQuery({
    queryKey: ['repost', postId, user?.id ?? 'anon'],
    queryFn: async () => {
      const [mine, all] = await Promise.all([
        user?.id
          ? api.from('reposts').select('id').eq('post_id', postId).eq('user_id', user.id).maybeSingle()
          : Promise.resolve({ data: null } as any),
        api.from('reposts').select('id', { count: 'exact', head: true }).eq('post_id', postId),
      ]);
      return { myRepostId: (mine as any)?.data?.id ?? null, count: (all as any).count ?? 0 };
    },
    enabled: !!postId,
    staleTime: 30_000,
  });

  const toggle = useMutation({
    mutationFn: async (note?: string) => {
      if (!user?.id) throw new Error('Sign in to repost');
      if (data?.myRepostId) {
        const { error } = await api.from('reposts').delete().eq('id', data.myRepostId);
        if (error) throw error;
        return 'removed' as const;
      }
      const { error } = await api.from('reposts').insert({ user_id: user.id, post_id: postId, note: note ?? null });
      if (error) throw error;
      return 'added' as const;
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['repost', postId, user?.id ?? 'anon'] });
      qc.invalidateQueries({ queryKey: ['my-reposts'] });
      toast({ title: result === 'added' ? 'Reposted to your profile' : 'Repost removed' });
    },
    onError: (e: any) => toast({ title: 'Repost failed', description: e.message, variant: 'destructive' }),
  });

  return {
    isReposted: !!data?.myRepostId,
    repostCount: data?.count ?? 0,
    toggleRepost: (note?: string) => toggle.mutate(note),
    isPending: toggle.isPending,
  };
};

export const useUserReposts = (userId?: string) =>
  useQuery({
    queryKey: ['my-reposts', userId ?? 'none'],
    queryFn: async () => {
      const { data, error } = await api
        .from('reposts')
        .select('id, note, created_at, post_id, posts(*, post_images(*))')
        .eq('user_id', userId!)
        .not('post_id', 'is', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!userId,
  });
