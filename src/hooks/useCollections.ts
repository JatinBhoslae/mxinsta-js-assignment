import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

export interface Collection {
  id: string;
  user_id: string;
  name: string;
  cover_image: string | null;
  is_private: boolean;
  created_at: string;
  item_count?: number;
}

export const useCollections = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: collections = [], isLoading } = useQuery({
    queryKey: ['collections', user?.id],
    queryFn: async () => {
      const { data, error } = await api
        .from('collections')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Collection[];
    },
    enabled: !!user?.id,
  });

  const createCollection = useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await api
        .from('collections')
        .insert({ user_id: user?.id, name })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['collections', user?.id] });
    },
  });

  const deleteCollection = useMutation({
    mutationFn: async (collectionId: string) => {
      const { error } = await api
        .from('collections')
        .delete()
        .eq('id', collectionId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['collections', user?.id] });
    },
  });

  return {
    collections,
    isLoading,
    createCollection: (name: string) => createCollection.mutateAsync(name),
    deleteCollection: (id: string) => deleteCollection.mutate(id),
    isCreating: createCollection.isPending,
  };
};

export const useCollectionItems = (collectionId: string) => {
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['collection-items', collectionId],
    queryFn: async () => {
      const { data, error } = await api
        .from('collection_items')
        .select(`
          id, added_at,
          post_id,
          reel_id
        `)
        .eq('collection_id', collectionId)
        .order('added_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!collectionId,
  });

  return { items, isLoading };
};

export const useAddToCollection = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ collectionId, postId, reelId }: { collectionId: string; postId?: string; reelId?: string }) => {
      const { error } = await api
        .from('collection_items')
        .insert({
          collection_id: collectionId,
          post_id: postId || null,
          reel_id: reelId || null,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['collection-items'] });
      queryClient.invalidateQueries({ queryKey: ['collections'] });
    },
  });
};
