import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useWallet, useWalletTransactions, useTopUp, useCreatorEarnings, usePaymentHistory, paymentRequest } from '@/hooks/useWallet';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Wallet as WalletIcon, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { format } from 'date-fns';

const TYPE_COLORS: Record<string, string> = {
  topup: 'text-green-600',
  earnings: 'text-green-600',
  gift_received: 'text-green-600',
  refund: 'text-green-600',
  purchase: 'text-foreground',
  gift_sent: 'text-foreground',
  subscription: 'text-foreground',
  ad_spend: 'text-foreground',
  fee: 'text-muted-foreground',
  payout: 'text-foreground',
};

const Wallet: React.FC = () => {
  const { data: wallet } = useWallet();
  const { data: txns = [] } = useWalletTransactions();
  const { data: earnings = [] } = useCreatorEarnings();
  const topup = useTopUp();
  const { data: payments = [], isError: historyError } = usePaymentHistory();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [amount, setAmount] = useState('25');
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const returned = params.get('payment');
  const intentId = params.get('intent_id');
  const [paymentStatus, setPaymentStatus] = useState('');
  useEffect(() => {
    if (!intentId || !['success', 'cancelled'].includes(returned ?? '')) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setPaymentStatus('Verifying payment with Stripe…');
    const finish = (status: string) => {
      if (!active) return;
      void qc.invalidateQueries({ queryKey: ['payment-history'] });
      if (status === 'succeeded') {
        setPaymentStatus('Payment successful. Wallet credited.');
        qc.invalidateQueries({ queryKey: ['wallet'] });
        qc.invalidateQueries({ queryKey: ['wallet-txns'] });
      } else if (status === 'cancelled' || status === 'failed') {
        setPaymentStatus(`Payment ${status}. No money was added.`);
      } else return false;
      return true;
    };
    const poll = async (remaining: number) => {
      try {
        const data = await paymentRequest(`/status/${intentId}`);
        if (!active || finish(data.status)) return;
        if (remaining > 0) timer = setTimeout(() => void poll(remaining - 1), 2000);
        else setPaymentStatus('Payment pending. Refresh later to verify the final status.');
      } catch (e) { if (active) setPaymentStatus(e instanceof Error ? e.message : 'Could not verify payment'); }
    };
    void paymentRequest(`/${returned === 'cancelled' ? 'cancel' : 'confirm'}/${intentId}`, 'POST')
      .then((data) => { if (active && !finish(data?.status)) void poll(15); })
      .catch((error) => {
        if (active) setPaymentStatus(error instanceof Error ? error.message : 'Could not verify payment. Please retry from Payment history.');
      });
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [intentId, returned, qc]);

  const cancelPending = async (id: string) => {
    setCancellingId(id);
    try {
      const data = await paymentRequest(`/cancel/${id}`, 'POST');
      setPaymentStatus(data.status === 'succeeded' ? 'Payment successful. Wallet credited.'
        : data.status === 'cancelled' ? 'Payment cancelled. No money was added.'
        : data.status === 'failed' ? 'Payment failed. No money was added.'
        : 'Payment is still pending. Check again later.');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['payment-history'] }),
        qc.invalidateQueries({ queryKey: ['wallet'] }),
        qc.invalidateQueries({ queryKey: ['wallet-txns'] }),
      ]);
    } catch (error) {
      setPaymentStatus(error instanceof Error ? error.message : 'Cancellation failed. Please retry.');
    } finally { setCancellingId(null); }
  };

  const totalEarnings = earnings.reduce((s, e) => s + Number(e.amount), 0);
  const pendingPayout = earnings.filter(e => e.status === 'pending').reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="max-w-[935px] mx-auto p-4 space-y-6">
      <header className="flex items-center gap-3">
        <WalletIcon className="w-7 h-7" />
        <h1 className="text-2xl font-bold">Wallet</h1>
      </header>

      {paymentStatus && <Card className="p-4 flex items-center justify-between gap-2" role="status">
        <span>{paymentStatus}</span>
        <Button variant="ghost" size="sm" onClick={() => { setPaymentStatus(''); setParams({}, { replace: true }); }}>Dismiss</Button>
      </Card>}
      <Card className="p-6 bg-gradient-to-br from-primary/10 to-primary/5">
        <div className="text-sm text-muted-foreground">Available balance</div>
        <div className="text-4xl font-bold mt-1">
          ${Number(wallet?.balance ?? 0).toFixed(2)}{' '}
          <span className="text-base text-muted-foreground font-normal">{wallet?.currency ?? 'USD'}</span>
        </div>
        <div className="flex items-center gap-2 mt-4">
          <Input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="max-w-[160px]"
            min={0.5}
            step="0.01"
            max={10000}
          />
          <Button onClick={() => topup.mutate(Number(amount))} disabled={topup.isPending || Number(amount) < 0.5 || Number(amount) > 10000 || !Number.isFinite(Number(amount))}>
            {topup.isPending ? 'Opening Checkout…' : 'Top up with Stripe'}
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Total earnings</div>
          <div className="text-xl font-semibold">${totalEarnings.toFixed(2)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Pending payout</div>
          <div className="text-xl font-semibold">${pendingPayout.toFixed(2)}</div>
        </Card>
      </div>

      <Tabs defaultValue="txns">
        <TabsList>
          <TabsTrigger value="txns">Transactions</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="earnings">Earnings</TabsTrigger>
        </TabsList>
        <TabsContent value="txns" className="space-y-2 mt-4">
          {txns.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No transactions yet.</p>
          )}
          {txns.map((t) => {
            const positive = Number(t.amount) >= 0;
            return (
              <Card key={t.id} className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${positive ? 'bg-green-100 dark:bg-green-900/30' : 'bg-muted'}`}>
                    {positive ? <ArrowDownLeft className="w-4 h-4 text-green-600" /> : <ArrowUpRight className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="font-medium capitalize">{t.type.replace('_', ' ')}</div>
                    <div className="text-xs text-muted-foreground">
                      {format(new Date(t.created_at), 'MMM d, h:mm a')}
                    </div>
                  </div>
                </div>
                <div className={`font-semibold ${TYPE_COLORS[t.type] ?? ''}`}>
                  {positive ? '+' : ''}${Number(t.amount).toFixed(2)}
                </div>
              </Card>
            );
          })}
        </TabsContent>
        <TabsContent value="payments" className="space-y-2 mt-4">
          {historyError && <p role="alert" className="text-sm text-destructive">Could not load payment history. Please refresh.</p>}
          {!historyError && payments.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">No Stripe payments yet.</p>}
          {payments.map((p) => (
            <Card key={p.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium">{Number(p.amount).toFixed(2)} {p.currency}</div>
                <div className="text-xs text-muted-foreground">{format(new Date(p.created_at), 'MMM d, h:mm a')}</div>
                {p.failure_reason && p.status !== 'succeeded' && <div className="text-xs text-destructive">Last attempt: {p.failure_reason.replace(/_/g, ' ')}{p.status === 'pending' ? ' (retryable)' : ''}</div>}
              </div>
              <div className="flex items-center gap-2">
                <span className={p.status === 'succeeded' ? 'text-green-600 capitalize' : 'capitalize'}>{p.status}</span>
                {p.status === 'pending' && p.has_session && <Button size="sm" variant="outline" disabled={cancellingId !== null} onClick={() => void cancelPending(p.id)}>{cancellingId === p.id ? 'Cancelling…' : 'Cancel'}</Button>}
              </div>
            </Card>
          ))}
        </TabsContent>
        <TabsContent value="earnings" className="space-y-2 mt-4">
          {earnings.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No earnings yet.</p>
          )}
          {earnings.map((e) => (
            <Card key={e.id} className="p-3 flex items-center justify-between">
              <div>
                <div className="font-medium capitalize">{e.source}</div>
                <div className="text-xs text-muted-foreground">
                  {format(new Date(e.created_at), 'MMM d, yyyy')} · {e.status}
                </div>
              </div>
              <div className="font-semibold text-green-600">+${Number(e.amount).toFixed(2)}</div>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Wallet;
