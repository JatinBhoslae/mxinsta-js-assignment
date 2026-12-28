import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

export type AppRole = 'admin' | 'moderator' | 'user';

export const useUserRoles = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['user-roles', user?.id ?? 'anon'],
    queryFn: async (): Promise<AppRole[]> => {
      if (!user?.id) return [];
      const { data, error } = await api
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id);
      if (error) return [];
      return (data ?? []).map((r) => r.role as AppRole);
    },
    enabled: !!user?.id,
    staleTime: 60_000,
  });
};

export const useIsAdmin = () => {
  const { data } = useUserRoles();
  const roles = data ?? [];
  return roles.includes('admin') || roles.includes('moderator');
};
