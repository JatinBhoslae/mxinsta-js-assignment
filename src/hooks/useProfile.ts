import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export interface Profile {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  is_verified: boolean;
  is_private: boolean;
  account_type: 'personal' | 'creator' | 'business';
  creator_category: string | null;
  business_category: string | null;
  posts_count: number;
  followers_count: number;
  following_count: number;
  business_email?: string | null;
  business_phone?: string | null;
  business_address?: string | null;
  website_url: string | null;
  phone_number?: string | null;
  date_of_birth?: string | null;
  sensitive_content_filter?: boolean;
  language?: string;
  quiet_mode?: boolean;
  quiet_mode_until?: string | null;
  hidden_words?: string[] | null;
  comment_filter_enabled?: boolean;
  pronouns?: string | null;
  bio_links?: { url: string; label: string }[] | null;
  activity_status_enabled?: boolean | null;
  gender?: string | null;
  show_threads_badge?: boolean | null;
  ai_generated_label?: boolean | null;
  show_account_suggestions?: boolean | null;
  created_at: string;
  updated_at: string;
}

const PUBLIC_PROFILE_COLUMNS = 'id, user_id, username, display_name, avatar_url, bio, is_verified, is_private, account_type, creator_category, business_category, posts_count, followers_count, following_count, website_url, pronouns, bio_links, activity_status_enabled, gender, show_threads_badge, ai_generated_label, show_account_suggestions, sensitive_content_filter, language, quiet_mode, quiet_mode_until, hidden_words, comment_filter_enabled, created_at, updated_at';

type PrivateProfileUpdates = Pick<Profile, 'phone_number' | 'date_of_birth' | 'business_email' | 'business_phone' | 'business_address'>;

export const useProfile = (userId?: string) => {
  const { user } = useAuth();
  const targetUserId = userId || user?.id;

  return useQuery({
    queryKey: ['profile', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return null;
      const { data, error } = await api
        .from('profiles')
        .select(PUBLIC_PROFILE_COLUMNS)
        .eq('user_id', targetUserId)
        .single();
      
      if (error) throw error;
      return data as Profile;
    },
    enabled: !!targetUserId,
  });
};

export const useCurrentUserProfile = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['profile', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;

      const [{ data: profile, error: profileError }, { data: privateProfile, error: privateError }] = await Promise.all([
        api
          .from('profiles')
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq('user_id', user.id)
          .single(),
        api
          .from('profile_private' as any)
          .select('phone_number, date_of_birth, business_email, business_phone, business_address')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (profileError) throw profileError;
      if (privateError) throw privateError;

      return { ...(profile as object), ...(privateProfile as object | null) } as Profile;
    },
    enabled: !!user?.id,
  });
};

export const useUpdateProfile = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (updates: Partial<Profile>) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { phone_number, date_of_birth, business_email, business_phone, business_address, ...publicUpdates } = updates;
      const privateUpdates: PrivateProfileUpdates = {
        phone_number,
        date_of_birth,
        business_email,
        business_phone,
        business_address,
      };
      const hasPrivateUpdates = Object.values(privateUpdates).some((value) => value !== undefined);
      const hasPublicUpdates = Object.keys(publicUpdates).length > 0;

      let data = null;

      if (hasPublicUpdates) {
        const { data: profileData, error } = await api
          .from('profiles')
          .update(publicUpdates)
          .eq('user_id', user.id)
          .select(PUBLIC_PROFILE_COLUMNS)
          .single();
        
        if (error) throw error;
        data = profileData;
      }

      if (hasPrivateUpdates) {
        const { error } = await api
          .from('profile_private' as any)
          .upsert({ user_id: user.id, ...privateUpdates }, { onConflict: 'user_id' });

        if (error) throw error;
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
      toast({
        title: 'Profile updated',
        description: 'Your changes have been saved.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to update profile.',
        variant: 'destructive',
      });
    },
  });
};

export const useSearchProfiles = (query: string) => {
  return useQuery({
    queryKey: ['profiles', 'search', query],
    queryFn: async () => {
      if (!query.trim()) return [];
      
      const { data, error } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified, is_private, account_type, bio, followers_count, following_count, posts_count, website_url, creator_category, business_category')
        .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
        .limit(20);
      
      if (error) throw error;
      return data as Profile[];
    },
    enabled: query.length > 0,
  });
};
