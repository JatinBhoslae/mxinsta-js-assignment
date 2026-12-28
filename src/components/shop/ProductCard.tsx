import React from 'react';
import { Product } from '@/hooks/useProducts';
import { cn } from '@/lib/utils';
import { ShoppingBag } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onClick?: () => void;
  showPrice?: boolean;
  className?: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onClick,
  showPrice = true,
  className,
}) => {
  const mainImage = product.images?.[0]?.image_url;
  const hasDiscount = product.compare_at_price && product.compare_at_price > product.price;

  const formatPrice = (price: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(price);
  };

  return (
    <div
      onClick={onClick}
      className={cn(
        'group cursor-pointer overflow-hidden',
        className
      )}
    >
      <div className="aspect-square relative bg-muted">
        {mainImage ? (
          <img
            src={mainImage}
            alt={product.name}
            className="w-full h-full object-cover transition-transform group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <ShoppingBag className="w-8 h-8 text-muted-foreground" />
          </div>
        )}
        
        {/* Shopping bag indicator */}
        <div className="absolute bottom-2 left-2">
          <div className="bg-background/90 backdrop-blur-sm rounded-full p-1.5">
            <ShoppingBag className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Out of stock overlay */}
        {!product.is_available && (
          <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">Sold out</span>
          </div>
        )}

        <div className="absolute inset-0 bg-foreground/0 group-hover:bg-foreground/10 transition-colors" />
      </div>

      {showPrice && (
        <div className="p-2">
          <h3 className="text-sm font-medium truncate">{product.name}</h3>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {formatPrice(product.price, product.currency)}
            </span>
            {hasDiscount && (
              <span className="text-xs text-muted-foreground line-through">
                {formatPrice(product.compare_at_price!, product.currency)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
