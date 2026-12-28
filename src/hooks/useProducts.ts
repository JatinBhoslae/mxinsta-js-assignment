import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface Product {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  currency: string;
  inventory_count: number;
  is_available: boolean;
  category: string | null;
  tags: string[] | null;
  created_at: string;
  updated_at: string;
  images?: ProductImage[];
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  position: number;
  created_at: string;
}

export interface CreateProductInput {
  name: string;
  description?: string;
  price: number;
  compare_at_price?: number;
  currency?: string;
  inventory_count?: number;
  is_available?: boolean;
  category?: string;
  tags?: string[];
}

// Get products for a specific user (shop)
export const useUserProducts = (userId: string | undefined) => {
  return useQuery({
    queryKey: ['products', userId],
    queryFn: async () => {
      if (!userId) return [];
      
      const { data: products, error } = await api
        .from('products')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Fetch images for each product
      const productIds = products.map(p => p.id);
      const { data: images } = await api
        .from('product_images')
        .select('*')
        .in('product_id', productIds)
        .order('position', { ascending: true });

      return products.map(product => ({
        ...product,
        images: images?.filter(img => img.product_id === product.id) || [],
      })) as Product[];
    },
    enabled: !!userId,
  });
};

// Get own products (for shop management)
export const useMyProducts = () => {
  const { user } = useAuth();
  return useUserProducts(user?.id);
};

// Get single product with images
export const useProduct = (productId: string | undefined) => {
  return useQuery({
    queryKey: ['product', productId],
    queryFn: async () => {
      if (!productId) return null;
      
      const { data: product, error } = await api
        .from('products')
        .select('*')
        .eq('id', productId)
        .single();

      if (error) throw error;

      const { data: images } = await api
        .from('product_images')
        .select('*')
        .eq('product_id', productId)
        .order('position', { ascending: true });

      return {
        ...product,
        images: images || [],
      } as Product;
    },
    enabled: !!productId,
  });
};

// Create product
export const useCreateProduct = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: CreateProductInput) => {
      if (!user?.id) throw new Error('Not authenticated');

      const { data, error } = await api
        .from('products')
        .insert({
          user_id: user.id,
          name: input.name,
          description: input.description || null,
          price: input.price,
          compare_at_price: input.compare_at_price || null,
          currency: input.currency || 'USD',
          inventory_count: input.inventory_count ?? 0,
          is_available: input.is_available ?? true,
          category: input.category || null,
          tags: input.tags || null,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Product created successfully');
    },
    onError: (error) => {
      toast.error('Failed to create product: ' + error.message);
    },
  });
};

// Update product
export const useUpdateProduct = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Product> & { id: string }) => {
      const { data, error } = await api
        .from('products')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product', data.id] });
      toast.success('Product updated successfully');
    },
    onError: (error) => {
      toast.error('Failed to update product: ' + error.message);
    },
  });
};

// Delete product
export const useDeleteProduct = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (productId: string) => {
      const { error } = await api
        .from('products')
        .delete()
        .eq('id', productId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Product deleted');
    },
    onError: (error) => {
      toast.error('Failed to delete product: ' + error.message);
    },
  });
};

// Add product image
export const useAddProductImage = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ productId, file }: { productId: string; file: File }) => {
      if (!user?.id) throw new Error('Not authenticated');

      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${productId}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await api.storage
        .from('product-images')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = api.storage
        .from('product-images')
        .getPublicUrl(fileName);

      const { data, error } = await api
        .from('product_images')
        .insert({
          product_id: productId,
          image_url: publicUrl,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['product', variables.productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (error) => {
      toast.error('Failed to upload image: ' + error.message);
    },
  });
};

// Delete product image
export const useDeleteProductImage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ imageId, productId }: { imageId: string; productId: string }) => {
      const { error } = await api
        .from('product_images')
        .delete()
        .eq('id', imageId);

      if (error) throw error;
      return productId;
    },
    onSuccess: (productId) => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (error) => {
      toast.error('Failed to delete image: ' + error.message);
    },
  });
};
