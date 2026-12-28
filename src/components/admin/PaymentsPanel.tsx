import React from 'react';
import { Wallet, ArrowDownToLine, ArrowUpFromLine, ShieldAlert } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useAdminPayments } from '@/hooks/useAdmin';
import { SectionCard } from './AdminWidgets';

const fmtMoney = (n: number) =>
  `$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TYPE_LABELS: Record<string, string> = {
  topup: 'Top-ups',
  payout: 'Payouts',
  purchase: 'Purchases',
  fee: 'Fees',
  earnings: 'Earnings',
  refund: 'Refunds',
  gift_sent: 'Gifts sent',
  gift_received: 'Gifts received',
  subscription: 'Subscriptions',
  ad_spend: 'Ad spend',
};

/**
 * Payments oversight (worker: payments processor). Shows platform-wide
 * wallet_transactions totals by type (dataset 'revenue', live today) plus
 * recent topup/payout rows and payout requests when the generic reads are
 * visible to admins. RLS-scoped reads yield a clean empty state.
 */
export const PaymentsPanel: React.FC = () => {
  const { data, isLoading } = useAdminPayments();

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  const byType = data?.byType ?? [];
  const topup = byType.find((t) => t.type === 'topup');
  const payout = byType.find((t) => t.type === 'payout');
  const recent = data?.recent ?? [];
  const payouts = data?.payouts ?? [];
  const scoped = data?.scoped ?? false;

  return (
    <div className="space-y-4">
      {/* Headline totals */}
      <div className="grid grid-cols-2 gap-3 animate-fade-in">
        <div className="p-4 rounded-xl border flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ArrowDownToLine className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Top-up volume</p>
            <p className="text-lg font-semibold tabular-nums truncate">{fmtMoney(topup?.total ?? 0)}</p>
          </div>
        </div>
        <div className="p-4 rounded-xl border flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ArrowUpFromLine className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Payout volume</p>
            <p className="text-lg font-semibold tabular-nums truncate">{fmtMoney(payout?.total ?? 0)}</p>
          </div>
        </div>
      </div>

      <SectionCard
        title="Wallet transactions by type"
        subtitle="Platform-wide totals (wallet_transactions)"
        right={<Wallet className="w-4 h-4 text-muted-foreground" />}
      >
        {byType.length === 0 ? (
          <p className="text-sm text-muted-foreground">No wallet transaction totals available yet.</p>
        ) : (
          <div className="space-y-1.5">
            {byType.map((t) => (
              <div key={t.type} className="flex items-center justify-between gap-3 p-2 rounded-lg border">
                <span className="text-sm">{TYPE_LABELS[t.type] ?? t.type}</span>
                <span className={`text-sm tabular-nums font-medium ${t.total < 0 ? 'text-destructive' : ''}`}>
                  {t.total < 0 ? `-${fmtMoney(t.total)}` : fmtMoney(t.total)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Payout requests"
        subtitle="Creator payout requests (payouts)"
        right={<ArrowUpFromLine className="w-4 h-4 text-muted-foreground" />}
      >
        {payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {scoped
              ? 'Payout rows are owner-scoped by RLS until a dedicated admin dataset lands. Platform totals above remain accurate.'
              : 'No payout requests yet.'}
          </p>
        ) : (
          <div className="space-y-2">
            {payouts.map((p, idx) => (
              <div key={String(p.id ?? idx)} style={{ animationDelay: `${idx * 40}ms` }} className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium tabular-nums">{fmtMoney(Number(p.amount ?? 0))}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.method_type && <span className="capitalize">{String(p.method_type).replace(/_/g, ' ')}</span>}
                    {p.created_at && <span> · {new Date(p.created_at).toLocaleString()}</span>}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize">{String(p.status ?? 'pending')}</Badge>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Recent top-up activity"
        subtitle="Latest wallet top-ups"
        right={<ArrowDownToLine className="w-4 h-4 text-muted-foreground" />}
      >
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {scoped
              ? 'Individual transactions are owner-scoped by RLS until a dedicated admin dataset lands.'
              : 'No recent top-up activity.'}
          </p>
        ) : (
          <div className="space-y-2">
            {recent.map((t, idx) => (
              <div key={String(t.id ?? idx)} style={{ animationDelay: `${idx * 40}ms` }} className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium tabular-nums">{fmtMoney(Number(t.amount ?? 0))}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.created_at && <span>{new Date(t.created_at).toLocaleString()}</span>}
                  </p>
                </div>
                <Badge variant="secondary" className="capitalize">{String(t.type ?? 'topup')}</Badge>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {scoped && (
        <p className="text-xs text-muted-foreground flex items-center gap-2 px-1">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Row-level reads are RLS-scoped; a server-side admin payments dataset will unlock per-row oversight.
        </p>
      )}
    </div>
  );
};