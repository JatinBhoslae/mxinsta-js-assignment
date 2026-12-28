import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface CartItem {
  id: string;
  user_id: string;
  product_id: string;
  quantity: number;
  product?: {
    id: string;
    name: string;
    price: number;
    currency: string;
    user_id: string;
    is_available: boolean;
    inventory_count: number;
    images?: { image_url: string }[];
  };
}

export const useCart = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['cart', user?.id],
    queryFn: async (): Promise<CartItem[]> => {
      if (!user?.id) return [];
      const { data, error } = await api
        .from('cart_items')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const productIds = (data ?? []).map((c) => c.product_id);
      if (productIds.length === 0) return [];
      const { data: products } = await api
        .from('products')
        .select('id, name, price, currency, user_id, is_available, inventory_count')
        .in('id', productIds);
      const { data: images } = await api
        .from('product_images')
        .select('product_id, image_url, position')
        .in('product_id', productIds)
        .order('position', { ascending: true });
      return (data ?? []).map((c) => {
        const product = products?.find((p) => p.id === c.product_id);
        return {
          ...c,
          product: product
            ? { ...product, images: images?.filter((i) => i.product_id === product.id) ?? [] }
            : undefined,
        };
      });
    },
    enabled: !!user?.id,
  });
};

export const useAddToCart = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ productId, quantity = 1 }: { productId: string; quantity?: number }) => {
      if (!user?.id) throw new Error('Not authenticated');
      const { data: existing } = await api
        .from('cart_items')
        .select('id, quantity')
        .eq('user_id', user.id)
        .eq('product_id', productId)
        .maybeSingle();
      if (existing) {
        const { error } = await api
          .from('cart_items')
          .update({ quantity: existing.quantity + quantity })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await api
          .from('cart_items')
          .insert({ user_id: user.id, product_id: productId, quantity });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cart', user?.id] });
      toast.success('Added to bag');
    },
    onError: (e: Error) => toast.error(e.message),
  });
};

export const useUpdateCartQuantity = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity }: { id: string; quantity: number }) => {
      if (quantity <= 0) {
        const { error } = await api.from('cart_items').delete().eq('id', id);
        if (error) throw error;
        return;
      }
      const { error } = await api.from('cart_items').update({ quantity }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cart', user?.id] }),
  });
};

export const useRemoveFromCart = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.from('cart_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cart', user?.id] }),
  });
};

export interface CheckoutInput {
  shipping: {
    name: string;
    address: string;
    city: string;
    zip: string;
    country: string;
  };
  items: CartItem[];
}

export const useCheckout = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ shipping, items }: CheckoutInput) => {
      if (!user?.id) throw new Error('Not authenticated');
      if (items.length === 0) throw new Error('Cart is empty');

      // Group items by seller — orders table has a single seller_id per order
      const bySeller = new Map<string, CartItem[]>();
      for (const it of items) {
        if (!it.product) continue;
        const sellerId = it.product.user_id;
        if (!bySeller.has(sellerId)) bySeller.set(sellerId, []);
        bySeller.get(sellerId)!.push(it);
      }

      const orderIds: string[] = [];
      for (const [sellerId, sellerItems] of bySeller) {
        const total = sellerItems.reduce(
          (sum, it) => sum + (it.product?.price ?? 0) * it.quantity,
          0
        );
        const currency = sellerItems[0].product?.currency ?? 'USD';
        const { data: order, error: orderError } = await api
          .from('orders')
          .insert({
            buyer_id: user.id,
            seller_id: sellerId,
            total_amount: total,
            currency,
            shipping_address: shipping,
            status: 'pending',
          })
          .select()
          .single();
        if (orderError) throw orderError;

        // The generic insert API only accepts ONE row per request — insert
        // each order item individually (an array payload fails).
        for (const it of sellerItems) {
          const { error: itemsError } = await api
            .from('order_items')
            .insert({
              order_id: order.id,
              product_id: it.product_id,
              quantity: it.quantity,
              unit_price: it.product?.price ?? 0,
            });
          if (itemsError) throw itemsError;
        }
        orderIds.push(order.id);
      }

      // Clear cart
      await api.from('cart_items').delete().eq('user_id', user.id);
      return orderIds;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cart', user?.id] });
      qc.invalidateQueries({ queryKey: ['orders', user?.id] });
      toast.success('Order placed!');
    },
    onError: (e: Error) => toast.error(e.message),
  });
};

export const useOrders = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['orders', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await api
        .from('orders')
        .select('*')
        .eq('buyer_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user?.id,
  });
};
