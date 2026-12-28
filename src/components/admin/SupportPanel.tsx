import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { LifeBuoy, MessageSquare, BookOpen, Plus, Send } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { adminAction, useAdminSupport } from '@/hooks/useAdmin';

const tone: Record<string, string> = {
  open: 'bg-amber-500/15 text-amber-600',
  answered: 'bg-sky-500/15 text-sky-600',
  closed: 'bg-muted text-muted-foreground',
};

type ArticleDraft = {
  id?: string; slug: string; title: string; body: string; category: string; locale: string; is_published: boolean; sort_order: string;
};
const emptyArticle: ArticleDraft = { slug: '', title: '', body: '', category: 'general', locale: 'en', is_published: true, sort_order: '0' };

// Flat rows from the `support` dataset (routes/admin.ts dataset==='support').
type SupportTicket = {
  id: string;
  subject: string;
  status: string;
  priority: string;
  category: string;
  body: string;
  username?: string | null;
  avatar_url?: string | null;
  created_at: string;
};
type HelpArticle = {
  id: string; slug: string; title: string; body: string; category: string; locale: string; is_published: boolean; sort_order: number;
};
type TicketMessage = { id: string; body: string; is_staff: boolean; created_at: string };

export const SupportPanel: React.FC = () => {
  const { data, isLoading } = useAdminSupport();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [status, setStatus] = useState('open');
  const [selected, setSelected] = useState<any>(null);
  const [reply, setReply] = useState('');
  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [busy, setBusy] = useState(false);

  const tickets = useMemo(
    () => ((data?.tickets ?? []) as any[]).filter((t) => status === 'all' || t.status === status),
    [data, status]
  );
  // Server answers `{ tickets, articles }` with flat ticket rows (username/
  // avatar_url joined from profiles — routes/admin.ts dataset==='support');
  // there is no `counts` payload, so derive the KPI numbers client-side.
  const allTickets = useMemo(() => (data?.tickets ?? []) as SupportTicket[], [data]);
  const counts = useMemo(
    () => ({
      open: allTickets.filter((t) => t.status === 'open').length,
      answered: allTickets.filter((t) => t.status === 'answered').length,
      closed: allTickets.filter((t) => t.status === 'closed').length,
      articles: ((data?.articles ?? []) as HelpArticle[]).length,
    }),
    [allTickets, data],
  );

  // The support dataset returns tickets WITHOUT their message thread; fetch it
  // lazily when a ticket is opened (support_ticket_messages is auth-readable
  // via the generic data API).
  const { data: thread } = useQuery({
    queryKey: ['admin-support-thread', selected?.id],
    queryFn: async () => {
      const { data, error } = await api
        .from('support_ticket_messages')
        .select('id, body, is_staff, created_at')
        .eq('ticket_id', selected.id)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as TicketMessage[];
    },
    enabled: !!selected?.id,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-support'] });

  const send = async () => {
    if (!selected || !reply.trim()) return;
    setBusy(true);
    try {
      await adminAction({ action: 'reply_ticket', id: selected.id, body: reply });
      toast({ title: 'Reply sent' });
      setReply('');
      setSelected(null);
      refresh();
    } catch (e: any) {
      toast({ title: 'Reply failed', description: e.message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const setTicket = async (id: string, patch: Record<string, unknown>) => {
    try {
      await adminAction({ action: 'update_ticket', id, ...patch });
      refresh();
    } catch (e: any) {
      toast({ title: 'Update failed', description: e.message, variant: 'destructive' });
    }
  };

  const saveArticle = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await adminAction({ action: 'upsert_help_article', article: { ...draft, sort_order: Number(draft.sort_order) } });
      toast({ title: draft.id ? 'Article updated' : 'Article published' });
      setDraft(null);
      refresh();
    } catch (e: any) {
      toast({ title: 'Save failed', description: e.message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Open tickets', value: counts.open, icon: LifeBuoy },
          { label: 'Answered', value: counts.answered, icon: MessageSquare },
          { label: 'Closed', value: counts.closed, icon: MessageSquare },
          { label: 'Help articles', value: counts.articles, icon: BookOpen },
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

      <Tabs defaultValue="tickets">
        <TabsList>
          <TabsTrigger value="tickets">Support inbox</TabsTrigger>
          <TabsTrigger value="help">Help centre</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="mt-3 space-y-3">
          <div className="flex gap-2 flex-wrap">
            {['open', 'answered', 'closed', 'all'].map((s) => (
              <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} className="capitalize" onClick={() => setStatus(s)}>{s}</Button>
            ))}
          </div>
          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {isLoading && <p className="p-6 text-sm text-muted-foreground">Loading tickets…</p>}
              {!isLoading && !tickets.length && <p className="p-6 text-sm text-muted-foreground">Nothing in this queue.</p>}
              {tickets.map((t) => (
                <button key={t.id} onClick={() => setSelected(t)} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/50 transition-colors">
                  <Avatar className="w-9 h-9">
                    <AvatarImage src={t.avatar_url ?? undefined} />
                    <AvatarFallback>{t.username?.[0] ?? '?'}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{t.subject}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      @{t.username ?? 'unknown'} · {t.category} · {new Date(t.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant="secondary" className="capitalize">{t.priority}</Badge>
                  <Badge variant="secondary" className={tone[t.status] ?? ''}>{t.status}</Badge>
                </button>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="help" className="mt-3 space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setDraft({ ...emptyArticle })}><Plus className="w-4 h-4 mr-1" /> New article</Button>
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Articles</CardTitle></CardHeader>
            <CardContent className="p-0 divide-y divide-border">
              {((data?.articles ?? []) as any[]).map((a) => (
                <div key={a.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{a.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{a.category} · /{a.slug} · {a.locale}</p>
                  </div>
                  <Switch
                    checked={a.is_published}
                    onCheckedChange={async (v) => {
                      await adminAction({ action: 'toggle_help_article', id: a.id, is_published: v });
                      refresh();
                    }}
                  />
                  <Button size="sm" variant="outline" onClick={() => setDraft({
                    id: a.id, slug: a.slug, title: a.title, body: a.body, category: a.category,
                    locale: a.locale, is_published: a.is_published, sort_order: String(a.sort_order),
                  })}>Edit</Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader><SheetTitle>{selected?.subject}</SheetTitle></SheetHeader>
          {selected && (
            <div className="space-y-4 mt-4">
              <div className="flex gap-2">
                {['open', 'answered', 'closed'].map((s) => (
                  <Button key={s} size="sm" variant={selected.status === s ? 'default' : 'outline'} className="capitalize"
                    onClick={() => { setTicket(selected.id, { status: s }); setSelected({ ...selected, status: s }); }}>{s}</Button>
                ))}
              </div>
              <div className="flex gap-2">
                {['low', 'normal', 'high', 'urgent'].map((p) => (
                  <Button key={p} size="sm" variant={selected.priority === p ? 'secondary' : 'ghost'} className="capitalize"
                    onClick={() => { setTicket(selected.id, { priority: p }); setSelected({ ...selected, priority: p }); }}>{p}</Button>
                ))}
              </div>
              <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{selected.body}</div>
              <div className="space-y-2">
                {(thread ?? []).map((m: any) => (
                  <div key={m.id} className={`rounded-md p-3 text-sm ${m.is_staff ? 'bg-primary/10 ml-6' : 'bg-muted mr-6'}`}>
                    <p className="text-[11px] text-muted-foreground mb-1">
                      {m.is_staff ? 'Support' : `@${selected.username ?? 'user'}`} · {new Date(m.created_at).toLocaleString()}
                    </p>
                    {m.body}
                  </div>
                ))}
              </div>
              <Textarea placeholder="Write a reply…" value={reply} onChange={(e) => setReply(e.target.value)} />
              <Button className="w-full" disabled={busy || !reply.trim()} onClick={send}><Send className="w-4 h-4 mr-1" /> Send reply</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{draft?.id ? 'Edit article' : 'New article'}</DialogTitle></DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Title</Label><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
                <div><Label>Slug</Label><Input value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} /></div>
                <div><Label>Category</Label><Input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></div>
                <div><Label>Locale</Label><Input value={draft.locale} onChange={(e) => setDraft({ ...draft, locale: e.target.value })} /></div>
              </div>
              <div><Label>Body</Label><Textarea rows={8} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></div>
              <div className="flex items-center justify-between">
                <Label>Published</Label>
                <Switch checked={draft.is_published} onCheckedChange={(v) => setDraft({ ...draft, is_published: v })} />
              </div>
              <Button className="w-full" disabled={busy} onClick={saveArticle}>Save article</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
