import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Store, Handshake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useAdminMarketplaceOffers, adminUpdateOfferStatus } from '@/hooks/useAdmin';
import { SectionCard } from './AdminWidgets';

const STATUS_FILTERS = ['all', 'open', 'accepted', 'declined', 'completed', 'withdrawn'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const statusBadge = (status: string) => {
  const s = (status ?? '').toLowerCase();
  if (s === 'accepted' || s === 'completed') {
    return (
      <Badge className="bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white border-0 capitalize">
        {s}
      </Badge>
    );
  }
  if (s === 'declined' || s === 'withdrawn') return <Badge variant="outline" className="capitalize">{s}</Badge>;
  return <Badge variant="secondary" className="capitalize">{s || 'open'}</Badge>;
};

/**
 * Creator marketplace oversight (worker: negotiation flow). Lists
 * marketplace_offers with status/negotiation state and lets admins review
 * each offer. Reads through the admin 'marketplace' dataset when live, else
 * the generic table read; renders a clean empty state while neither exists.
 */
export const MarketplacePanel: React.FC = () => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading } = useAdminMarketplaceOffers();

  const offers = useMemo(() => {
    const rows = data ?? [];
    return filter === 'all' ? rows : rows.filter((o) => (o.status ?? '').toLowerCase() === filter);
  }, [data, filter]);

  const setStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      await adminUpdateOfferStatus(id, status);
      qc.invalidateQueries({ queryKey: ['admin-marketplace-offers'] });
      toast({ title: `Offer marked ${status}` });
    } catch (e: any) {
      toast({ title: 'Update failed', description: e.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <Skeleton className="h-40 rounded-lg" />;

  const counts = useMemo(() => {
    const rows = data ?? [];
    return {
      total: rows.length,
      open: rows.filter((o) => (o.status ?? '').toLowerCase() === 'open').length,
    };
  }, [data]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap animate-fade-in">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{counts.total} offer{counts.total === 1 ? '' : 's'}</span>
          <span>·</span>
          <span>{counts.open} open</span>
        </div>
        <div className="flex gap-1 flex-wrap">
          {STATUS_FILTERS.map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? 'default' : 'outline'}
              onClick={() => setFilter(f)}
              className={filter === f ? 'bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] hover:opacity-90 text-white capitalize' : 'capitalize'}
            >
              {f}
            </Button>
          ))}
        </div>
      </div>

      <SectionCard
        title="Marketplace offers"
        subtitle="Brand ↔ creator collaboration offers"
        right={<Store className="w-4 h-4 text-muted-foreground" />}
      >
        {offers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {(data ?? []).length === 0
              ? 'No marketplace offers yet. Offers appear here as brands and creators negotiate via the creator marketplace.'
              : 'No offers match this filter.'}
          </p>
        ) : (
          <div className="space-y-2">
            {offers.map((o, idx) => (
              <div
                key={o.id}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="flex items-center gap-3 p-3 rounded-lg border animate-fade-in flex-wrap"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {o.brand_username ? `@${o.brand_username}` : o.brand_id ? `Brand ${o.brand_id.slice(0, 8)}…` : 'Brand'}
                    <span className="text-muted-foreground mx-1.5">→</span>
                    {o.creator_username ? `@${o.creator_username}` : o.creator_id ? `Creator ${o.creator_id.slice(0, 8)}…` : 'Creator'}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                    {o.rate != null && <span>Rate ${o.rate.toLocaleString()}</span>}
                    {o.negotiation_state && <span className="capitalize">· {o.negotiation_state.replace(/_/g, ' ')}</span>}
                    {o.round != null && <span>· round {o.round}</span>}
                    {o.created_at && <span>· {new Date(o.created_at).toLocaleDateString()}</span>}
                  </p>
                  {o.message && <p className="text-xs text-muted-foreground mt-1 line-clamp-2 italic">“{o.message}”</p>}
                </div>
                {statusBadge(o.status)}
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" disabled={busyId === o.id} onClick={() => setStatus(o.id, 'accepted')}>
                    <Handshake className="w-4 h-4 mr-1" /> Approve
                  </Button>
                  <Button size="sm" variant="destructive" disabled={busyId === o.id} onClick={() => setStatus(o.id, 'declined')}>
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
};