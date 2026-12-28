import React, { useState } from 'react';
import { Gift } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useDonateToFundraiser, type Fundraiser } from '@/hooks/useFundraisers';
import { cn } from '@/lib/utils';

interface Props {
  fundraiser: Fundraiser;
}

const currencySymbol = (code: string) => {
  switch ((code || 'USD').toUpperCase()) {
    case 'EUR': return '€';
    case 'GBP': return '£';
    case 'JPY': return '¥';
    default: return '$';
  }
};

export const FundraiserCard: React.FC<Props> = ({ fundraiser }) => {
  const donate = useDonateToFundraiser();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<string>('');
  const [message, setMessage] = useState<string>('');

  const goal = Number(fundraiser.goal_amount ?? 0);
  const raised = Number(fundraiser.raised_amount ?? 0);
  const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
  const sym = currencySymbol(fundraiser.currency);

  const deadline = fundraiser.deadline ? new Date(fundraiser.deadline) : null;
  const msLeft = deadline ? deadline.getTime() - Date.now() : 0;
  const daysLeft = msLeft > 0 ? Math.ceil(msLeft / (1000 * 60 * 60 * 24)) : 0;

  const onDonate = async () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return;
    try {
      await donate.mutateAsync({ fundraiserId: fundraiser.id, amount: amt, message });
      setOpen(false);
      setAmount('');
      setMessage('');
    } catch {
      /* error handled in mutation */
    }
  };

  return (
    <>
      <div className="card-premium shadow-sm-premium p-4">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-sm leading-tight">{fundraiser.title}</h3>
          <Gift className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        </div>
        {fundraiser.description && (
          <p className="text-xs text-muted-foreground mb-3 line-clamp-3">{fundraiser.description}</p>
        )}

        {/* Progress bar */}
        <div className="mb-2">
          <div className="h-2 rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-1 text-xs">
            <span className="font-semibold">{sym}{raised.toFixed(2)} raised</span>
            <span className="text-muted-foreground">of {sym}{goal.toFixed(2)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {deadline
              ? daysLeft > 0
                ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`
                : 'Ended'
              : 'No deadline'}
          </span>
          <Button size="sm" onClick={() => setOpen(true)}>
            Donate
          </Button>
        </div>
      </div>

      {/* Donate dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Donate to "{fundraiser.title}"</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{sym}</span>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="Amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={cn('pl-7')}
              />
            </div>
            <Input
              placeholder="Add a message (optional)"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={140}
            />
          </div>
          <DialogFooter>
            <Button onClick={onDonate} disabled={donate.isPending} className="w-full">
              {donate.isPending ? 'Donating…' : 'Donate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default FundraiserCard;
