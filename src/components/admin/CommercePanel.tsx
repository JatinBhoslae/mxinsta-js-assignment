import React from 'react';
import { useAdminCommerce, adminAction } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDistanceToNow } from 'date-fns';

export const CommercePanel: React.FC = () => {
  const { products, orders } = useAdminCommerce();
  const qc = useQueryClient();
  const { toast } = useToast();

  const toggleProduct = async (id: string, is_available: boolean) => {
    try {
      await adminAction({ action: 'toggle_product', id, is_available: !is_available });
      qc.invalidateQueries({ queryKey: ['admin-commerce'] });
      toast({ title: is_available ? 'Product hidden' : 'Product enabled' });
    } catch (e: any) {
      toast({ title: 'Failed', description: e.message, variant: 'destructive' });
    }
  };

  const setOrderStatus = async (id: string, status: string) => {
    try {
      await adminAction({ action: 'set_order_status', id, status });
      qc.invalidateQueries({ queryKey: ['admin-commerce'] });
      toast({ title: `Order ${status}` });
    } catch (e: any) {
      toast({ title: 'Failed', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <Tabs defaultValue="products">
      <TabsList>
        <TabsTrigger value="products">Products</TabsTrigger>
        <TabsTrigger value="orders">Orders</TabsTrigger>
      </TabsList>

      <TabsContent value="products" className="mt-3 space-y-2">
        {products.isLoading ? (
          <Skeleton className="h-32 rounded-lg" />
        ) : (products.data ?? []).length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">No products</Card>
        ) : (
          (products.data ?? []).map((p: any) => (
            <Card key={p.id} className="p-3 flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.currency} {Number(p.price).toFixed(2)} · stock {p.inventory_count} ·{' '}
                  {formatDistanceToNow(new Date(p.created_at), { addSuffix: true })}
                </p>
              </div>
              {!p.is_available && <Badge variant="secondary">Hidden</Badge>}
              <Button size="sm" variant="outline" onClick={() => toggleProduct(p.id, p.is_available)}>
                {p.is_available ? 'Hide' : 'Enable'}
              </Button>
            </Card>
          ))
        )}
      </TabsContent>

      <TabsContent value="orders" className="mt-3 space-y-2">
        {orders.isLoading ? (
          <Skeleton className="h-32 rounded-lg" />
        ) : (orders.data ?? []).length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">No orders</Card>
        ) : (
          (orders.data ?? []).map((o: any) => (
            <Card key={o.id} className="p-3 flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-mono truncate">#{o.id.slice(0, 8)}</p>
                <p className="text-xs text-muted-foreground">
                  {o.currency} {Number(o.total_amount).toFixed(2)} ·{' '}
                  {formatDistanceToNow(new Date(o.created_at), { addSuffix: true })}
                </p>
              </div>
              <Badge variant="outline" className="capitalize">{o.status}</Badge>
              {o.status !== 'cancelled' && (
                <Button size="sm" variant="outline" onClick={() => setOrderStatus(o.id, 'cancelled')}>Cancel</Button>
              )}
              {o.status !== 'refunded' && (
                <Button size="sm" variant="outline" onClick={() => setOrderStatus(o.id, 'refunded')}>Refund</Button>
              )}
            </Card>
          ))
        )}
      </TabsContent>
    </Tabs>
  );
};
