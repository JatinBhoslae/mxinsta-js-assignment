import React, { useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCart, useUpdateCartQuantity, useRemoveFromCart, useCheckout } from '@/hooks/useCart';
import { Minus, Plus, Trash2, ShoppingBag } from 'lucide-react';

interface CheckoutDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Step = 'cart' | 'shipping' | 'review' | 'success';

export const CheckoutDrawer: React.FC<CheckoutDrawerProps> = ({ open, onOpenChange }) => {
  const { data: items = [] } = useCart();
  const updateQty = useUpdateCartQuantity();
  const removeItem = useRemoveFromCart();
  const checkout = useCheckout();

  const [step, setStep] = useState<Step>('cart');
  const [shipping, setShipping] = useState({
    name: '',
    address: '',
    city: '',
    zip: '',
    country: '',
  });

  const total = items.reduce((sum, it) => sum + (it.product?.price ?? 0) * it.quantity, 0);
  const currency = items[0]?.product?.currency ?? 'USD';
  const formatPrice = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);

  const canSubmitShipping =
    shipping.name && shipping.address && shipping.city && shipping.zip && shipping.country;

  const handlePlaceOrder = async () => {
    await checkout.mutateAsync({ shipping, items });
    setStep('success');
  };

  const handleClose = (next: boolean) => {
    if (!next) {
      // reset on close
      setTimeout(() => setStep('cart'), 200);
    }
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={handleClose}>
      <SheetContent side="right" className="w-full sm:max-w-md flex flex-col p-0">
        <SheetHeader className="px-4 py-3 border-b">
          <SheetTitle>
            {step === 'cart' && 'Shopping Bag'}
            {step === 'shipping' && 'Shipping'}
            {step === 'review' && 'Review Order'}
            {step === 'success' && 'Order Confirmed'}
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4">
          {step === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <ShoppingBag className="w-12 h-12 text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">Your bag is empty</p>
                </div>
              ) : (
                <ul className="space-y-4">
                  {items.map((item) => (
                    <li key={item.id} className="flex gap-3">
                      <div className="w-20 h-20 bg-muted rounded-md overflow-hidden flex-shrink-0">
                        {item.product?.images?.[0]?.image_url ? (
                          <img
                            src={item.product.images[0].image_url}
                            alt={item.product.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ShoppingBag className="w-6 h-6 text-muted-foreground" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{item.product?.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatPrice(item.product?.price ?? 0)}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() =>
                              updateQty.mutate({ id: item.id, quantity: item.quantity - 1 })
                            }
                            className="w-7 h-7 rounded-full border flex items-center justify-center hover:bg-muted"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-sm w-6 text-center">{item.quantity}</span>
                          <button
                            onClick={() =>
                              updateQty.mutate({ id: item.id, quantity: item.quantity + 1 })
                            }
                            className="w-7 h-7 rounded-full border flex items-center justify-center hover:bg-muted"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => removeItem.mutate(item.id)}
                            className="ml-auto text-muted-foreground hover:text-destructive"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {step === 'shipping' && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="name">Full name</Label>
                <Input
                  id="name"
                  value={shipping.name}
                  onChange={(e) => setShipping({ ...shipping, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  value={shipping.address}
                  onChange={(e) => setShipping({ ...shipping, address: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={shipping.city}
                    onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="zip">ZIP</Label>
                  <Input
                    id="zip"
                    value={shipping.zip}
                    onChange={(e) => setShipping({ ...shipping, zip: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="country">Country</Label>
                <Input
                  id="country"
                  value={shipping.country}
                  onChange={(e) => setShipping({ ...shipping, country: e.target.value })}
                />
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-sm mb-2">Ship to</h3>
                <p className="text-sm text-muted-foreground">
                  {shipping.name}
                  <br />
                  {shipping.address}
                  <br />
                  {shipping.city}, {shipping.zip}
                  <br />
                  {shipping.country}
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-sm mb-2">Items</h3>
                <ul className="space-y-1 text-sm">
                  {items.map((it) => (
                    <li key={it.id} className="flex justify-between">
                      <span className="truncate pr-2">
                        {it.product?.name} × {it.quantity}
                      </span>
                      <span>{formatPrice((it.product?.price ?? 0) * it.quantity)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {step === 'success' && (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <ShoppingBag className="w-8 h-8 text-primary" />
              </div>
              <h3 className="font-semibold">Thank you for your order!</h3>
              <p className="text-sm text-muted-foreground">
                You'll receive a confirmation email shortly.
              </p>
            </div>
          )}
        </div>

        {step !== 'success' && items.length > 0 && (
          <div className="border-t p-4 space-y-3">
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span>{formatPrice(total)}</span>
            </div>
            {step === 'cart' && (
              <Button className="w-full" onClick={() => setStep('shipping')}>
                Checkout
              </Button>
            )}
            {step === 'shipping' && (
              <Button
                className="w-full"
                disabled={!canSubmitShipping}
                onClick={() => setStep('review')}
              >
                Continue
              </Button>
            )}
            {step === 'review' && (
              <Button
                className="w-full"
                disabled={checkout.isPending}
                onClick={handlePlaceOrder}
              >
                {checkout.isPending ? 'Placing order…' : 'Place order'}
              </Button>
            )}
          </div>
        )}

        {step === 'success' && (
          <div className="border-t p-4">
            <Button className="w-full" onClick={() => handleClose(false)}>
              Done
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};
