import React, { useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useGiftsCatalog, useSendGift } from '@/hooks/useGifts';
import { useWallet } from '@/hooks/useWallet';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  recipientId: string;
  contextType: 'live' | 'reel' | 'post';
  contextId?: string;
}

export const GiftPicker: React.FC<Props> = ({ open, onOpenChange, recipientId, contextType, contextId }) => {
  const { data: gifts = [] } = useGiftsCatalog();
  const { data: wallet } = useWallet();
  const send = useSendGift();
  const [selected, setSelected] = useState<string | null>(null);

  const onSend = () => {
    if (!selected) return;
    send.mutate(
      { recipientId, giftId: selected, contextType, contextId },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Send a gift</SheetTitle>
        </SheetHeader>
        <div className="text-sm text-muted-foreground mb-3">
          Balance: ${(wallet?.balance ?? 0).toFixed(2)}
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 my-4">
          {gifts.map((g) => (
            <button
              key={g.id}
              onClick={() => setSelected(g.id)}
              className={cn(
                'flex flex-col items-center p-3 rounded-xl border transition-all',
                selected === g.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
              )}
            >
              <span className="text-3xl mb-1">{g.icon}</span>
              <span className="text-xs font-medium">{g.name}</span>
              <span className="text-xs text-muted-foreground">${Number(g.price).toFixed(2)}</span>
            </button>
          ))}
        </div>
        <Button onClick={onSend} disabled={!selected || send.isPending} className="w-full">
          Send gift
        </Button>
      </SheetContent>
    </Sheet>
  );
};
