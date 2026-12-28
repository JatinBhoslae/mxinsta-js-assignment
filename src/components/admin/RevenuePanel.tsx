import React from 'react';
import { useAdminRevenue } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DollarSign, Gift, Store } from 'lucide-react';
import { SectionCard, ProgressRow, CountUp } from './AdminWidgets';

const Stat: React.FC<{ label: string; value: number; icon: React.ElementType; index?: number }> = ({
  label, value, icon: Icon, index = 0,
}) => (
  <Card className="p-4 animate-fade-in" style={{ animationDelay: `${index * 40}ms` }}>
    <div className="flex items-center justify-between mb-2">
      <span className="text-xs text-muted-foreground uppercase tracking-wide">{label}</span>
      <Icon className="w-4 h-4 text-muted-foreground" />
    </div>
    <div className="text-2xl font-bold"><CountUp value={value} prefix="$" decimals={2} /></div>
  </Card>
);

const pretty = (t: string) => t.replace(/_/g, ' ');

/**
 * Renders the real `revenue` dataset: `{ by_type, platform_fees, gift_volume }`
 * (server/src/routes/admin.ts). The previous version read fields the server
 * never sent (giftFees/shopFees/adSpend/series/recentTx) and displayed $NaN.
 */
export const RevenuePanel: React.FC = () => {
  const { data, isLoading } = useAdminRevenue();

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
      </div>
    );
  }

  // Signed wallet totals split by direction; fees are what the platform earned.
  const inflow = data.byType.filter((r) => r.total > 0);
  const outflow = data.byType.filter((r) => r.total < 0);
  const maxInflow = Math.max(1, ...inflow.map((r) => Math.abs(r.total)));
  const maxOutflow = Math.max(1, ...outflow.map((r) => Math.abs(r.total)));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Stat index={0} label="Platform fees (orders)" value={data.platformFees} icon={DollarSign} />
        <Stat index={1} label="Gift volume" value={data.giftVolume} icon={Gift} />
        <Stat index={2} label="Creator earnings" value={inflow.find((r) => r.type === 'earnings')?.total ?? 0} icon={Store} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SectionCard index={0} title="Wallet inflow by type" subtitle="Positive wallet_transactions totals">
          {inflow.length === 0 ? (
            <p className="text-sm text-muted-foreground">No inflow recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {inflow.map((r) => (
                <ProgressRow key={r.type} label={pretty(r.type)} value={Math.abs(r.total)} total={maxInflow} />
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard index={1} title="Wallet outflow by type" subtitle="Negative wallet_transactions totals">
          {outflow.length === 0 ? (
            <p className="text-sm text-muted-foreground">No outflow recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {outflow.map((r) => (
                <ProgressRow key={r.type} label={pretty(r.type)} value={Math.abs(r.total)} total={maxOutflow} />
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <p className="text-xs text-muted-foreground">
        Figures come from wallet_transactions, order_fees and gift_transactions on the live database.
      </p>
    </div>
  );
};