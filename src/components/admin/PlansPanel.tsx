import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, DollarSign, Users, Repeat, BadgeCheck, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';
import { adminAction, useAdminPlans } from '@/hooks/useAdmin';
import { ConfirmDialog } from './ConfirmDialog';

type PlanDraft = {
  id?: string;
  code: string;
  name: string;
  description: string;
  price: string;
  billing_period: string;
  badge_type: string;
  features: string;
  is_active: boolean;
  sort_order: string;
};

const empty: PlanDraft = {
  code: '', name: '', description: '', price: '0', billing_period: 'monthly',
  badge_type: 'verified', features: '', is_active: true, sort_order: '0',
};

export const PlansPanel: React.FC = () => {
  const { data, isLoading } = useAdminPlans();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const demoMode = useDemoMode();
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const stats = data?.stats ?? { activeSubs: 0, verifiedSubs: 0, mrr: 0, verifiedMrr: 0 };
  const plans = (data?.plans ?? []) as any[];

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await adminAction({
        action: 'upsert_plan',
        plan: {
          ...draft,
          price: Number(draft.price),
          sort_order: Number(draft.sort_order),
          features: draft.features.split('\n').map((f) => f.trim()).filter(Boolean),
        },
      });
      toast({ title: draft.id ? 'Plan updated' : 'Plan created' });
      setDraft(null);
      qc.invalidateQueries({ queryKey: ['admin-plans'] });
    } catch (e: any) {
      toast({ title: 'Save failed', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (plan: any) => {
    try {
      await adminAction({ action: 'toggle_plan', id: plan.id, is_active: !plan.is_active });
      qc.invalidateQueries({ queryKey: ['admin-plans'] });
    } catch (e: any) {
      toast({ title: 'Update failed', description: e.message, variant: 'destructive' });
    }
  };

  const removePlan = async (id: string) => {
    try {
      await adminAction({ action: 'delete_plan', id });
      qc.invalidateQueries({ queryKey: ['admin-plans'] });
      toast({ title: 'Plan deleted' });
    } catch (e: any) {
      toast({ title: 'Delete failed', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total MRR', value: `$${stats.mrr.toLocaleString()}`, icon: DollarSign },
          { label: 'Verified MRR', value: `$${stats.verifiedMrr.toLocaleString()}`, icon: BadgeCheck },
          { label: 'Active subscriptions', value: stats.activeSubs, icon: Users },
          { label: 'Verified subscribers', value: stats.verifiedSubs, icon: Repeat },
        ].map((s) => (
          <Card key={s.label} className="hover-scale">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <s.icon className="w-4 h-4 text-primary" />
              </div>
              <p className="text-2xl font-semibold mt-1">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex justify-between items-center">
        <h2 className="text-sm font-semibold">Subscription plans</h2>
        <Button size="sm" onClick={() => setDraft({ ...empty })}><Plus className="w-4 h-4 mr-1" /> New plan</Button>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading plans…</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id} className={p.is_active ? '' : 'opacity-60'}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{p.code}</p>
                </div>
                <Switch checked={p.is_active} onCheckedChange={() => toggle(p)} />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-2xl font-semibold">
                ${Number(p.price).toFixed(2)}
                <span className="text-xs font-normal text-muted-foreground">/{p.billing_period}</span>
              </p>
              <Badge variant="secondary" className="capitalize">{p.badge_type}</Badge>
              <p className="text-xs text-muted-foreground">{p.description}</p>
              <ul className="text-xs space-y-1">
                {(p.features ?? []).map((f: string) => <li key={f}>· {f}</li>)}
              </ul>
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() =>
                  setDraft({
                    id: p.id, code: p.code, name: p.name, description: p.description ?? '',
                    price: String(p.price), billing_period: p.billing_period, badge_type: p.badge_type,
                    features: (p.features ?? []).join('\n'), is_active: p.is_active, sort_order: String(p.sort_order),
                  })
                }
              >
                Edit plan
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="w-full text-destructive hover:text-destructive"
                disabled={demoMode}
                title={demoMode ? DEMO_DELETE_MESSAGE : undefined}
                onClick={() => setDeleteTarget(p)}
              >
                <Trash2 className="w-4 h-4 mr-1" /> Delete
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{draft?.id ? 'Edit plan' : 'New plan'}</DialogTitle></DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Code</Label><Input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></div>
                <div><Label>Name</Label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
                <div><Label>Price</Label><Input type="number" step="0.01" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></div>
                <div><Label>Billing period</Label><Input value={draft.billing_period} onChange={(e) => setDraft({ ...draft, billing_period: e.target.value })} /></div>
                <div><Label>Badge type</Label><Input value={draft.badge_type} onChange={(e) => setDraft({ ...draft, badge_type: e.target.value })} /></div>
                <div><Label>Sort order</Label><Input type="number" value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })} /></div>
              </div>
              <div><Label>Description</Label><Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
              <div><Label>Features (one per line)</Label><Textarea rows={5} value={draft.features} onChange={(e) => setDraft({ ...draft, features: e.target.value })} /></div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={draft.is_active} onCheckedChange={(v) => setDraft({ ...draft, is_active: v })} />
              </div>
              <Button className="w-full" disabled={busy} onClick={save}>Save plan</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete this plan?"
        description={`"${deleteTarget?.name ?? 'This plan'}" will be permanently removed. Existing subscriber badges are unaffected until renewal.`}
        confirmLabel="Delete plan"
        destructive
        onConfirm={() => { if (deleteTarget) removePlan(deleteTarget.id); }}
      />
    </div>
  );
};
