import React, { useEffect, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import {
  Database, Loader2, RefreshCw, Trash2, Download, Send, Server, Cpu, HardDrive,
  ShieldCheck, Bell, Wrench, Sparkles,
} from 'lucide-react';
import { SectionCard, StatCard, LiveDot } from './AdminWidgets';
import { ConfirmDialog } from './ConfirmDialog';
import { useAdminInsights } from '@/hooks/useAdmin';

export const SystemPanel: React.FC = () => {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: ins } = useAdminInsights();

  const [seeding, setSeeding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [demoing, setDemoing] = useState(false);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [purgeConfirm, setPurgeConfirm] = useState(false);
  const [broadcast, setBroadcast] = useState('');
  const [sending, setSending] = useState(false);

  // Console feature switches persist server-side in `admin_settings`
  // (POST /admin/settings, audited, admin-gated) — no more per-browser
  // localStorage drift.
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await api.functions.invoke('admin-settings', {
        method: 'POST',
        body: { action: 'get' },
      });
      if (error || cancelled) return;
      // 'get' with no key returns [{ key, value, updated_at }].
      const rows = Array.isArray(data) ? data : [];
      const next: Record<string, boolean> = {};
      for (const r of rows) {
        if (r?.key) next[String(r.key)] = !!(r.value as Record<string, unknown> | null)?.enabled;
      }
      setFlags(next);
    })();
    return () => { cancelled = true; };
  }, []);
  const setFlag = (key: string, value: boolean) => {
    setFlags((prev) => ({ ...prev, [key]: value }));
    void (async () => {
      const { error } = await api.functions.invoke('admin-settings', {
        method: 'POST',
        body: { action: 'set', key, value: { enabled: value } },
      });
      if (error) {
        toast({ title: `Failed to save ${key.replace(/_/g, ' ')}`, description: error.message, variant: 'destructive' });
        return;
      }
      toast({ title: `${key.replace(/_/g, ' ')} ${value ? 'enabled' : 'disabled'}` });
    })();
  };

  const invoke = async (fn: string, setter: (b: boolean) => void, okTitle: string) => {
    setter(true);
    try {
      const { data, error } = await api.functions.invoke(fn, { method: 'POST' });
      if (error) throw error;
      toast({ title: okTitle, description: typeof data === 'object' ? JSON.stringify(data).slice(0, 140) : undefined });
      qc.invalidateQueries();
    } catch (e: any) {
      toast({ title: `${fn} failed`, description: e.message ?? String(e), variant: 'destructive' });
    } finally {
      setter(false);
    }
  };

  const purgeExpiredStories = async () => {
    const { error, count } = await api
      .from('stories')
      .delete({ count: 'exact' })
      .lt('expires_at', new Date().toISOString());
    if (error) return toast({ title: 'Purge failed', description: error.message, variant: 'destructive' });
    toast({ title: `Purged ${count ?? 0} expired stories` });
    qc.invalidateQueries();
  };

  const sendBroadcast = async () => {
    if (!broadcast.trim()) return;
    setSending(true);
    try {
      const { data: profiles } = await api.from('profiles').select('user_id').limit(500);
      const me = (await api.auth.getUser()).data.user?.id;
      const rows = (profiles ?? []).map((p) => ({
        user_id: p.user_id,
        actor_id: me,
        type: 'system',
        message: broadcast.trim(),
      }));
      const { error } = await (api as any).from('notifications').insert(rows);
      if (error) throw error;
      toast({ title: `Announcement sent to ${rows.length} users` });
      setBroadcast('');
    } catch (e: any) {
      toast({ title: 'Broadcast failed', description: e.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const exportJson = async (table: string) => {
    const { data, error } = await (api as any).from(table).select('*').limit(1000);
    if (error) return toast({ title: 'Export failed', description: error.message, variant: 'destructive' });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${table}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Exported ${data?.length ?? 0} ${table} rows` });
  };

  const i = ins?.counts ?? ({} as Record<string, number>);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard index={0} label="Edge functions" value={5} icon={Server} tone="primary" />
        <StatCard index={1} label="Realtime channels" value={(i.liveNow ?? 0) + (i.conversations ?? 0)} icon={Cpu} tone="success" />
        <StatCard index={2} label="Scheduled queue" value={i.scheduled ?? 0} icon={HardDrive} tone="warning" />
        <StatCard index={3} label="Pending reports" value={i.pendingReports ?? 0} icon={ShieldCheck} tone="danger" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SectionCard title="Maintenance jobs" subtitle="Run backend tasks on demand" right={<LiveDot />}>
          <div className="grid sm:grid-cols-2 gap-2">
            <Button onClick={() => setConfirmSeed(true)} disabled={seeding} variant="outline" size="sm" className="justify-start">
              {seeding ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Database className="w-4 h-4 mr-2" />}
              {seeding ? 'Seeding…' : 'Seed demo content'}
            </Button>
            <Button onClick={() => invoke('publish-scheduled-posts', setPublishing, 'Publisher run complete')} disabled={publishing} variant="outline" size="sm" className="justify-start">
              {publishing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
              {publishing ? 'Running…' : 'Run scheduled publisher'}
            </Button>
            <Button onClick={() => invoke('create-demo-accounts', setDemoing, 'Demo accounts synced')} disabled={demoing} variant="outline" size="sm" className="justify-start">
              {demoing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
              {demoing ? 'Syncing…' : 'Sync demo accounts'}
            </Button>
            <Button onClick={() => setPurgeConfirm(true)} variant="outline" size="sm" className="justify-start">
              <Trash2 className="w-4 h-4 mr-2" /> Purge expired stories
            </Button>
            <Button onClick={() => qc.invalidateQueries()} variant="outline" size="sm" className="justify-start">
              <RefreshCw className="w-4 h-4 mr-2" /> Flush admin cache
            </Button>
            <Button onClick={() => window.location.reload()} variant="outline" size="sm" className="justify-start">
              <Wrench className="w-4 h-4 mr-2" /> Hard reload console
            </Button>
          </div>
        </SectionCard>

        <SectionCard index={1} title="Feature switches" subtitle="Console-side operational toggles">
          <div className="space-y-1">
            {[
              { key: 'auto_refresh', label: 'Auto-refresh dashboards' },
              { key: 'strict_moderation', label: 'Strict moderation prompts' },
              { key: 'show_experimental', label: 'Show experimental widgets' },
              { key: 'compact_tables', label: 'Compact table density' },
              { key: 'destructive_double_confirm', label: 'Double-confirm destructive actions' },
            ].map((f) => (
              <div key={f.key} className="flex items-center justify-between py-2 border-b last:border-0">
                <span className="text-sm">{f.label}</span>
                <Switch checked={!!flags[f.key]} onCheckedChange={(v) => setFlag(f.key, v)} />
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard index={2} title="Broadcast announcement" subtitle="Send an in-app notification to every member">
          <div className="flex gap-2">
            <Input value={broadcast} onChange={(e) => setBroadcast(e.target.value)} placeholder="Message to all users…" />
            <Button onClick={sendBroadcast} disabled={sending || !broadcast.trim()} size="sm">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
            <Bell className="w-3 h-3" /> Delivered to up to 500 accounts per run.
          </p>
        </SectionCard>

        <SectionCard index={3} title="Data export" subtitle="Download a JSON snapshot (max 1,000 rows)">
          <div className="flex flex-wrap gap-2">
            {['profiles', 'posts', 'reels', 'orders', 'promotions', 'reports'].map((t) => (
              <Button key={t} size="sm" variant="outline" onClick={() => exportJson(t)} className="capitalize">
                <Download className="w-3.5 h-3.5 mr-1.5" /> {t}
              </Button>
            ))}
          </div>
        </SectionCard>
      </div>

      <Card className="p-4 animate-fade-in">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-semibold">Environment</h3>
            <p className="text-xs text-muted-foreground">MXInsta backend · Realtime enabled · Storage buckets active</p>
          </div>
          <div className="flex gap-2">
            <Badge variant="secondary">Production</Badge>
            <Badge className="bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/15">All systems normal</Badge>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmSeed}
        onOpenChange={setConfirmSeed}
        title="Seed demo content?"
        description="This wipes existing demo content and regenerates posts, reels and stories. It can take 30–60 seconds."
        confirmLabel="Seed content"
        destructive
        onConfirm={() => { setConfirmSeed(false); invoke('seed-data', setSeeding, 'Seed complete'); }}
      />
      <ConfirmDialog
        open={purgeConfirm}
        onOpenChange={setPurgeConfirm}
        title="Purge expired stories?"
        description="Permanently deletes every story past its expiry time. This cannot be undone."
        confirmLabel="Purge"
        destructive
        onConfirm={() => { setPurgeConfirm(false); purgeExpiredStories(); }}
      />
    </div>
  );
};
