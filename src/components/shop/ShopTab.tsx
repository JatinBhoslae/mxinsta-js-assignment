import React, { useState } from 'react';
import { useUserProducts } from '@/hooks/useProducts';
import { ProductGrid } from './ProductGrid';
import { ProductDetailModal } from './ProductDetailModal';
import { AddProductModal } from './AddProductModal';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { Product } from '@/hooks/useProducts';

interface ShopTabProps {
  userId: string;
  isOwn: boolean;
}

export const ShopTab: React.FC<ShopTabProps> = ({ userId, isOwn }) => {
  const { data: products = [], isLoading } = useUserProducts(userId);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  return (
    <div className="pb-16">
      {/* Add product button for own profile */}
      {isOwn && (
        <div className="p-3 border-b border-border">
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setShowAddModal(true)}
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Product
          </Button>
        </div>
      )}

      <ProductGrid
        products={products}
        onProductClick={setSelectedProduct}
        isLoading={isLoading}
        emptyMessage={
          isOwn
            ? 'Add products to your shop to start selling'
            : 'No products available'
        }
      />

      <ProductDetailModal
        product={selectedProduct}
        open={!!selectedProduct}
        onOpenChange={(open) => !open && setSelectedProduct(null)}
      />

      {isOwn && (
        <AddProductModal
          open={showAddModal}
          onOpenChange={setShowAddModal}
        />
      )}
    </div>
  );
};
