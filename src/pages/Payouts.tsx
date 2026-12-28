import React, { useMemo, useState } from 'react';
import {
  Card,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DollarSign,
  ArrowUpRight,
  Landmark,
  Bitcoin,
  Smartphone,
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { useQuery } from '@tanstack/react-query';
import {
  usePayouts,
  useRequestPayout,
  useKycSubmission,
  useSubmitKyc,
  type PayoutRow,
} from '@/hooks/usePayouts';

/**
 * Web Payouts page — mirrors the mobile payouts screen
 * (mxinsta-app/src/app/payouts.tsx): earnings summary, KYC submission,
 * payout request form (bank / paypal / upi / crypto) and payout history.
 *
 * Statuses shown are exactly the DB CHECK set on `payouts.status`:
 *   pending | processing | paid | failed | cancelled  (never 'approved').
 */

type PayoutMethod = 'bank' | 'paypal' | 'upi' | 'crypto';

const PAYOUT_METHODS: { value: PayoutMethod; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'bank', label: 'Bank Transfer', icon: Landmark },
  { value: 'paypal', label: 'PayPal', icon: DollarSign },
  { value: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'crypto', label: 'Crypto', icon: Bitcoin },
];

const STATUS_STYLE: Record<string, { className: string; icon: React.ComponentType<{ className?: string }> }> = {
  pending: { className: 'text-muted-foreground bg-muted', icon: Clock },
  processing: { className: 'text-blue-600 bg-blue-100 dark:bg-blue-900/30', icon: Loader2 },
  paid: { className: 'text-green-600 bg-green-100 dark:bg-green-900/30', icon: CheckCircle2 },
  failed: { className: 'text-destructive bg-red-100 dark:bg-red-900/30', icon: XCircle },
  cancelled: { className: 'text-muted-foreground bg-muted', icon: Ban },
};

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`;
}

function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

const Payouts: React.FC = () => {
  const { user } = useAuth();
  const { data: payouts = [], isLoading: payoutsLoading } = usePayouts();
  const requestPayout = useRequestPayout();
  const { data: kyc } = useKycSubmission();
  const submitKyc = useSubmitKyc();

  // Earnings + balance summary (same sources as the mobile screen).
  const { data: earnings = [] } = useQuery({
    queryKey: ['creator-earnings', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await api.from('creator_earnings').select('*').eq('creator_id', user.id);
      return data ?? [];
    },
    enabled: !!user?.id,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await api.from('wallets').select('*').eq('user_id', user.id).maybeSingle();
      return data;
    },
    enabled: !!user?.id,
  });

  // KYC form
  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');

  // Payout form
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PayoutMethod>('bank');

  const totalEarnings = useMemo(() => earnings.reduce((s, e) => s + toNumber(e.amount), 0), [earnings]);
  const pendingEarnings = useMemo(
    () =>
      earnings
        .filter((e) => {
          const status = typeof e?.status === 'string' ? e.status.toLowerCase() : '';
          const isPending = status === 'pending' || status === 'unpaid' || status === 'processing' || (!status && !e?.paid_at);
          return isPending;
        })
        .reduce((s, e) => s + toNumber(e.amount), 0),
    [earnings],
  );
  const balance = toNumber(wallet?.balance ?? 0);

  const kycStatus = typeof kyc?.status === 'string' ? kyc.status : null;
  const kycApproved = kycStatus === 'approved';
  const kycPending = kycStatus === 'pending';

  const handleSubmitKyc = () => {
    const trimmedName = fullName.trim();
    const trimmedCountry = country.trim();
    const trimmedUrl = documentUrl.trim();
    if (!trimmedName || !trimmedCountry || !trimmedUrl) return;
    if (!/^https?:\/\//i.test(trimmedUrl)) return;
    submitKyc.mutate({ full_name: trimmedName, country: trimmedCountry, document_url: trimmedUrl });
  };

  const handleRequestPayout = () => {
    const amount = Number(amountInput.trim());
    if (!amountInput.trim() || !Number.isFinite(amount) || amount <= 0) return;
    requestPayout.mutate({ amount, method });
    setAmountInput('');
  };

  const payoutList: PayoutRow[] = Array.isArray(payouts) ? (payouts as PayoutRow[]) : [];

  return (
    <div className="max-w-[935px] mx-auto p-4 space-y-6">
      <header className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F05000] via-[#F02828] to-[#5000A0] flex items-center justify-center">
          <DollarSign className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Payouts</h1>
          <p className="text-sm text-muted-foreground">Earnings, identity verification and payout requests</p>
        </div>
      </header>

      {/* Earnings summary */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Earnings</h2>
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Total earned</div>
            <div className="text-xl font-semibold mt-1">{formatCurrency(totalEarnings)}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-muted-foreground">Pending</div>
            <div className="text-xl font-semibold mt-1">{formatCurrency(pendingEarnings)}</div>
          </Card>
        </div>
        <Card className="p-6 bg-gradient-to-br from-[#F05000]/10 to-[#5000A0]/5">
          <div className="text-sm text-muted-foreground">Available balance</div>
          <div className="text-4xl font-bold mt-1">{formatCurrency(balance)}</div>
        </Card>
      </section>

      {/* KYC */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Identity verification (KYC)
        </h2>
        {kyc ? (
          <Card className="p-4 flex items-center gap-3">
            {kycApproved ? (
              <ShieldCheck className="w-6 h-6 text-green-600 shrink-0" />
            ) : kycPending ? (
              <Clock className="w-6 h-6 text-muted-foreground shrink-0" />
            ) : (
              <XCircle className="w-6 h-6 text-destructive shrink-0" />
            )}
            <div>
              <div className="text-sm font-medium">Submission status</div>
              <div className={`text-sm font-semibold capitalize ${kycApproved ? 'text-green-600' : 'text-muted-foreground'}`}>
                {kycStatus ? kycStatus.replace(/_/g, ' ') : 'Submitted'}
              </div>
            </div>
          </Card>
        ) : (
          <Card className="p-4 space-y-3">
            <Input
              placeholder="Full legal name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={submitKyc.isPending}
            />
            <Input
              placeholder="Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              disabled={submitKyc.isPending}
            />
            <Input
              placeholder="https://… (link to your identity document)"
              value={documentUrl}
              onChange={(e) => setDocumentUrl(e.target.value)}
              disabled={submitKyc.isPending}
            />
            <Button
              onClick={handleSubmitKyc}
              disabled={submitKyc.isPending || !fullName.trim() || !country.trim() || !documentUrl.trim()}
              className="w-full sm:w-auto btn-gradient text-white"
            >
              {submitKyc.isPending ? 'Submitting…' : 'Submit for verification'}
            </Button>
          </Card>
        )}
      </section>

      {/* Request a payout */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Request a payout</h2>
        <Card className="p-4 space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="payout-amount">
              Amount (USD)
            </label>
            <Input
              id="payout-amount"
              type="number"
              min={1}
              step="0.01"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="max-w-[220px]"
              disabled={requestPayout.isPending}
            />
          </div>
          <div className="space-y-2">
            <div className="text-sm font-medium">Payout method</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PAYOUT_METHODS.map(({ value, label, icon: Icon }) => {
                const selected = method === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMethod(value)}
                    disabled={requestPayout.isPending}
                    className={`btn-press flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                      selected
                        ? 'border-transparent text-white btn-gradient'
                        : 'border-border text-foreground hover:bg-secondary/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Button
            onClick={handleRequestPayout}
            disabled={requestPayout.isPending || !amountInput.trim() || Number(amountInput) <= 0}
            className="w-full sm:w-auto btn-gradient text-white"
          >
            {requestPayout.isPending ? 'Requesting…' : 'Request payout'}
          </Button>
        </Card>
      </section>

      {/* Payout history */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Payout history</h2>
        <Card className="overflow-hidden">
          {payoutsLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading payouts…</div>
          ) : payoutList.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ArrowUpRight className="w-10 h-10 mx-auto text-muted-foreground" />
              <div className="font-medium">No payouts yet</div>
              <div className="text-sm text-muted-foreground">Your payout requests will appear here.</div>
            </div>
          ) : (
            payoutList.map((p, i) => {
              const status = (typeof p.status === 'string' && p.status.trim()) || 'pending';
              const style = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
              const StatusIcon = style.icon;
              return (
                <div
                  key={p.id ?? i}
                  className={`flex items-center gap-3 px-4 py-3 ${i < payoutList.length - 1 ? 'border-b border-border/60' : ''}`}
                >
                  <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{formatCurrency(toNumber(p.amount))}</div>
                    <div className="text-xs text-muted-foreground capitalize truncate">
                      {[p.method_type ? p.method_type.replace(/_/g, ' ') : '', p.created_at ? format(new Date(p.created_at), 'MMM d, yyyy') : '']
                        .filter(Boolean)
                        .join(' · ') || 'Payout request'}
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${style.className}`}>
                    <StatusIcon className="w-3.5 h-3.5" />
                    {status.replace(/_/g, ' ')}
                  </span>
                </div>
              );
            })
          )}
        </Card>
      </section>
    </div>
  );
};

export default Payouts;