import React, { useState } from 'react';
import { useCreatorTiers, useUpsertTier } from '@/hooks/useSubscriptions';
import { useGiftsReceived } from '@/hooks/useGifts';
import { useCreatorEarnings } from '@/hooks/useWallet';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { VerifiedBadgeCard } from '@/components/monetization/VerifiedBadgeCard';
import { VerificationRequestCard } from '@/components/profile/VerificationRequestCard';
import { PageHeader } from '@/components/layout/PageHeader';

import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/integrations/api/client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { format } from 'date-fns';

const Monetization: React.FC = () => {
  const { user } = useAuth();
  const { data: tiers = [] } = useCreatorTiers(user?.id);
  const { data: gifts = [] } = useGiftsReceived();
  const { data: earnings = [] as any[] } = useCreatorEarnings();
  const upsert = useUpsertTier();
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [price, setPrice] = useState('4.99');
  const [perks, setPerks] = useState('Exclusive posts\nEarly access\nMonthly Q&A');

  const handleAdd = () => {
    if (!name.trim()) return;
    upsert.mutate(
      { name: name.trim(), price: Number(price), perks: perks.split('\n').filter(Boolean) },
      {
        onSuccess: () => {
          setName('');
        },
      }
    );
  };

  const remove = async (id: string) => {
    await api.from('subscription_tiers').delete().eq('id', id);
    toast({ title: 'Tier removed' });
    qc.invalidateQueries({ queryKey: ['creator-tiers', user?.id] });
  };

  const earningsBySource = (earnings as any[]).reduce<Record<string, number>>((acc, e) => {
    acc[e.source] = (acc[e.source] ?? 0) + Number(e.amount);
    return acc;
  }, {});

  return (
    <div>
      <PageHeader title="Monetization" back />

      <div className="max-w-[935px] mx-auto p-4 space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <VerifiedBadgeCard />
        <VerificationRequestCard />
      </div>


      <Tabs defaultValue="tiers">
        <TabsList>
          <TabsTrigger value="tiers">Subscription Tiers</TabsTrigger>
          <TabsTrigger value="gifts">Gifts received</TabsTrigger>
          <TabsTrigger value="summary">Earnings summary</TabsTrigger>
        </TabsList>

        <TabsContent value="tiers" className="space-y-4 mt-4">
          <Card className="p-4 space-y-3">
            <h3 className="font-semibold">Add a tier</h3>
            <div className="grid grid-cols-2 gap-3">
              <Input placeholder="Tier name (e.g. Insider)" value={name} onChange={(e) => setName(e.target.value)} />
              <Input
                placeholder="Price USD"
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                min={0.99}
                step={0.5}
              />
            </div>
            <Textarea
              placeholder="One perk per line"
              value={perks}
              onChange={(e) => setPerks(e.target.value)}
              rows={3}
            />
            <Button onClick={handleAdd} disabled={upsert.isPending}>
              <Plus className="w-4 h-4 mr-1.5" /> Add tier
            </Button>
          </Card>

          {tiers.map((t) => (
            <Card key={t.id} className="p-4 flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold">{t.name}</div>
                <div className="text-sm text-muted-foreground">${Number(t.price).toFixed(2)} / mo</div>
                <ul className="text-xs text-muted-foreground mt-2 list-disc pl-4">
                  {(Array.isArray(t.perks) ? (t.perks as string[]) : []).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <Button variant="ghost" size="icon" onClick={() => remove(t.id)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="gifts" className="space-y-2 mt-4">
          {gifts.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">No gifts yet.</p>}
          {gifts.map((g: any) => (
            <Card key={g.id} className="p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{g.gifts_catalog?.icon}</span>
                <div>
                  <div className="font-medium">{g.gifts_catalog?.name ?? 'Gift'}</div>
                  <div className="text-xs text-muted-foreground">
                    {format(new Date(g.created_at), 'MMM d, h:mm a')}
                  </div>
                </div>
              </div>
              <div className="font-semibold text-green-600">+${Number(g.creator_earnings).toFixed(2)}</div>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="summary" className="space-y-2 mt-4">
          {Object.keys(earningsBySource).length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No earnings yet.</p>
          )}
          {Object.entries(earningsBySource).map(([src, amt]) => (
            <Card key={src} className="p-3 flex items-center justify-between">
              <div className="capitalize font-medium">{src}</div>
              <div className="font-semibold">${amt.toFixed(2)}</div>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
      </div>
    </div>
  );
};

export default Monetization;
