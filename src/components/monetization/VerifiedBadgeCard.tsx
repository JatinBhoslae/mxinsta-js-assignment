import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BadgeCheck, Loader2 } from 'lucide-react';
import { useMyVerifiedSub, useSubscribeVerified } from '@/hooks/useSubscriptions';
import { useWallet } from '@/hooks/useWallet';
import { format } from 'date-fns';

export const VerifiedBadgeCard: React.FC = () => {
  const { data: sub } = useMyVerifiedSub();
  const { data: wallet } = useWallet();
  const subscribe = useSubscribeVerified();
  const active = sub?.status === 'active' && new Date(sub.current_period_end) > new Date();

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
          <BadgeCheck className="w-7 h-7 text-primary" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold">Meta Verified</h3>
          <p className="text-sm text-muted-foreground">
            Get a verified badge, priority support, and proactive impersonation protection.
          </p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold">$11.99</div>
          <div className="text-xs text-muted-foreground">/ month</div>
        </div>
      </div>

      {active ? (
        <div className="flex items-center justify-between bg-muted/50 rounded-lg p-3">
          <div className="text-sm">
            <span className="font-medium">Active</span> · renews{' '}
            {format(new Date(sub!.current_period_end), 'MMM d, yyyy')}
          </div>
          <Button variant="outline" size="sm" disabled>Manage</Button>
        </div>
      ) : (
        <Button
          className="w-full"
          onClick={() => subscribe.mutate()}
          disabled={subscribe.isPending || (wallet?.balance ?? 0) < 11.99}
        >
          {subscribe.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {(wallet?.balance ?? 0) < 11.99 ? 'Add funds to subscribe' : 'Get Verified'}
        </Button>
      )}
    </Card>
  );
};
