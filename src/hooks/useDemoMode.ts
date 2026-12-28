import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

export const DEMO_DELETE_MESSAGE =
  'Demo mode is on — deleting is disabled. Everything else (create, edit, moderate) still works.';

/**
 * Global demo-mode switch stored in `public.app_settings`.
 * While enabled, the database blocks deletes on content tables for everyone,
 * including admins. This hook lets the UI reflect that instead of erroring.
 */
export const useDemoMode = () => {
  const { data } = useQuery({
    queryKey: ['app-settings', 'demo-mode'],
    queryFn: async () => {
      const { data, error } = await (api as any)
        .from('app_settings')
        .select('demo_mode')
        .maybeSingle();
      if (error) throw error;
      return Boolean(data?.demo_mode);
    },
    staleTime: 5 * 60_000,
  });

  // Default to protected while loading so no destructive action slips through.
  return data ?? true;
};
