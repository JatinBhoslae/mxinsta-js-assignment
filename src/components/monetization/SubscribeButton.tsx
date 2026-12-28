import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card } from '@/components/ui/card';
import { useCreatorTiers, useSubscribeToCreator } from '@/hooks/useSubscriptions';
import { useWallet } from '@/hooks/useWallet';
import { Sparkles } from 'lucide-react';

interface Props {
  creatorId: string;
}

export const SubscribeButton: React.FC<Props> = ({ creatorId }) => {
  const [open, setOpen] = useState(false);
  const { data: tiers = [] } = useCreatorTiers(creatorId);
  const { data: wallet } = useWallet();
  const subscribe = useSubscribeToCreator();

  if (tiers.length === 0) return null;

  return (
    <>
      <Button variant="default" size="sm" onClick={() => setOpen(true)}>
        <Sparkles className="w-4 h-4 mr-1.5" />
        Subscribe
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Subscribe to creator</DialogTitle>
          </DialogHeader>
          <div className="text-sm text-muted-foreground mb-2">
            Balance: ${(wallet?.balance ?? 0).toFixed(2)}
          </div>
          <div className="space-y-3">
            {tiers.map((t) => {
              const perks = Array.isArray(t.perks) ? (t.perks as string[]) : [];
              const insufficient = (wallet?.balance ?? 0) < Number(t.price);
              return (
                <Card key={t.id} className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h4 className="font-semibold">{t.name}</h4>
                      <p className="text-xs text-muted-foreground">${Number(t.price).toFixed(2)} / month</p>
                    </div>
                    <Button
                      size="sm"
                      disabled={insufficient || subscribe.isPending}
                      onClick={() =>
                        subscribe.mutate(
                          { creatorId, tierId: t.id },
                          { onSuccess: () => setOpen(false) }
                        )
                      }
                    >
                      {insufficient ? 'Low balance' : 'Subscribe'}
                    </Button>
                  </div>
                  {perks.length > 0 && (
                    <ul className="text-xs text-muted-foreground space-y-1 pl-4 list-disc">
                      {perks.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
