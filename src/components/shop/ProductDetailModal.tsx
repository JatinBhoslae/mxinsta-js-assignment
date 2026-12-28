import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Product } from '@/hooks/useProducts';
import { useAddToCart } from '@/hooks/useCart';
import { CheckoutDrawer } from './CheckoutDrawer';
import { ShoppingBag, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ProductDetailModalProps {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  open,
  onOpenChange,
}) => {
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [showCart, setShowCart] = useState(false);
  const addToCart = useAddToCart();

  if (!product) return null;

  const images = product.images || [];
  const hasMultipleImages = images.length > 1;
  const hasDiscount = product.compare_at_price && product.compare_at_price > product.price;
  const discountPercentage = hasDiscount
    ? Math.round((1 - product.price / product.compare_at_price!) * 100)
    : 0;

  const formatPrice = (price: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(price);
  };

  const nextImage = () => {
    setCurrentImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = () => {
    setCurrentImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        {/* Image carousel */}
        <div className="relative aspect-square bg-muted">
          {images.length > 0 ? (
            <>
              <img
                src={images[currentImageIndex]?.image_url}
                alt={product.name}
                className="w-full h-full object-cover"
              />
              
              {hasMultipleImages && (
                <>
                  <button
                    onClick={prevImage}
                    className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/80 backdrop-blur-sm rounded-full p-1.5 hover:bg-background transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={nextImage}
                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/80 backdrop-blur-sm rounded-full p-1.5 hover:bg-background transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  
                  {/* Dots */}
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {images.map((_, index) => (
                      <button
                        key={index}
                        onClick={() => setCurrentImageIndex(index)}
                        className={cn(
                          'w-1.5 h-1.5 rounded-full transition-colors',
                          index === currentImageIndex
                            ? 'bg-primary'
                            : 'bg-primary/40'
                        )}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <ShoppingBag className="w-16 h-16 text-muted-foreground" />
            </div>
          )}

          {/* Discount badge */}
          {hasDiscount && (
            <div className="absolute top-3 left-3 bg-destructive text-destructive-foreground text-xs font-semibold px-2 py-1 rounded">
              -{discountPercentage}%
            </div>
          )}

          {/* Sold out overlay */}
          {!product.is_available && (
            <div className="absolute inset-0 bg-background/70 flex items-center justify-center">
              <span className="text-lg font-semibold text-muted-foreground">Sold Out</span>
            </div>
          )}
        </div>

        {/* Product details */}
        <div className="p-4 space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{product.name}</h2>
            {product.category && (
              <p className="text-sm text-muted-foreground">{product.category}</p>
            )}
          </div>

          {/* Price */}
          <div className="flex items-center gap-3">
            <span className="text-2xl font-bold">
              {formatPrice(product.price, product.currency)}
            </span>
            {hasDiscount && (
              <span className="text-lg text-muted-foreground line-through">
                {formatPrice(product.compare_at_price!, product.currency)}
              </span>
            )}
          </div>

          {/* Description */}
          {product.description && (
            <p className="text-sm text-muted-foreground">{product.description}</p>
          )}

          {/* Inventory */}
          {product.inventory_count > 0 && product.inventory_count <= 5 && (
            <p className="text-sm text-orange-500">
              Only {product.inventory_count} left in stock
            </p>
          )}

          {/* Action buttons */}
          <div className="flex gap-2">
            <Button
              className="flex-1"
              variant="outline"
              disabled={!product.is_available || addToCart.isPending}
              onClick={() => addToCart.mutate({ productId: product.id })}
            >
              <ShoppingBag className="w-4 h-4 mr-2" />
              {addToCart.isPending ? 'Adding…' : 'Add to bag'}
            </Button>
            <Button
              className="flex-1"
              disabled={!product.is_available}
              onClick={async () => {
                await addToCart.mutateAsync({ productId: product.id });
                setShowCart(true);
              }}
            >
              {product.is_available ? 'Buy now' : 'Sold Out'}
            </Button>
          </div>
        </div>
      </DialogContent>
      <CheckoutDrawer open={showCart} onOpenChange={setShowCart} />
    </Dialog>
  );
};
