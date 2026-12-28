import React, { useMemo, useState } from 'react';
import { LifeBuoy, Search, MessageSquarePlus, ChevronRight, Send } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { useHelpArticles, useMyTickets, useSupportMutations, useTicketMessages } from '@/hooks/useSupport';

const CATEGORIES = ['account', 'privacy', 'billing', 'content', 'bug', 'other'];
const tone: Record<string, string> = {
  open: 'bg-amber-500/15 text-amber-600',
  answered: 'bg-sky-500/15 text-sky-600',
  closed: 'bg-muted text-muted-foreground',
};

const HelpCenter: React.FC = () => {
  const { data: articles = [], isLoading } = useHelpArticles();
  const { data: tickets = [] } = useMyTickets();
  const { createTicket, sendMessage } = useSupportMutations();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [reply, setReply] = useState('');
  const [form, setForm] = useState({ subject: '', body: '', category: 'account', priority: 'normal' });
  const { data: messages = [] } = useTicketMessages(selected?.id);

  const grouped = useMemo(() => {
    const q = search.toLowerCase();
    const filtered = articles.filter(
      (a: any) => !q || a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q)
    );
    return filtered.reduce((acc: Record<string, any[]>, a: any) => {
      (acc[a.category] ??= []).push(a);
      return acc;
    }, {});
  }, [articles, search]);

  return (
    <div className="max-w-[935px] mx-auto p-4 pb-24">
      <header className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <LifeBuoy className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold leading-tight">Help centre</h1>
            <p className="text-sm text-muted-foreground">Find answers or talk to our support team.</p>
          </div>
        </div>
      </header>

      <Tabs defaultValue="articles">
        <TabsList>
          <TabsTrigger value="articles">Browse help</TabsTrigger>
          <TabsTrigger value="tickets">My requests {tickets.length > 0 && <Badge variant="secondary" className="ml-2">{tickets.length}</Badge>}</TabsTrigger>
        </TabsList>

        <TabsContent value="articles" className="mt-4 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search help articles" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {isLoading && <p className="text-sm text-muted-foreground">Loading articles…</p>}
          {!isLoading && !Object.keys(grouped).length && (
            <p className="text-sm text-muted-foreground">No articles matched your search.</p>
          )}

          {Object.entries(grouped).map(([category, items]) => (
            <Card key={category}>
              <CardHeader className="pb-2"><CardTitle className="text-base capitalize">{category}</CardTitle></CardHeader>
              <CardContent>
                <Accordion type="single" collapsible>
                  {(items as any[]).map((a) => (
                    <AccordionItem key={a.id} value={a.id}>
                      <AccordionTrigger className="text-sm text-left">{a.title}</AccordionTrigger>
                      <AccordionContent className="text-sm text-muted-foreground whitespace-pre-wrap">{a.body}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardContent>
            </Card>
          ))}

          <Card className="bg-muted/40">
            <CardContent className="p-5 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="font-medium text-sm">Still need help?</p>
                <p className="text-sm text-muted-foreground">Create a support ticket and we'll reply in the app.</p>
              </div>
              <Button onClick={() => setOpen(true)}><MessageSquarePlus className="w-4 h-4 mr-1" /> Create ticket</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tickets" className="mt-4 space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setOpen(true)}><MessageSquarePlus className="w-4 h-4 mr-1" /> New ticket</Button>
          </div>
          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {!tickets.length && <p className="p-6 text-sm text-muted-foreground">You haven't created any support requests yet.</p>}
              {tickets.map((t: any) => (
                <button key={t.id} onClick={() => setSelected(t)} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/50 transition-colors">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{t.subject}</p>
                    <p className="text-xs text-muted-foreground">{t.category} · {new Date(t.created_at).toLocaleDateString()}</p>
                  </div>
                  <Badge variant="secondary" className={tone[t.status] ?? ''}>{t.status}</Badge>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </button>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Create a support ticket</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Subject</Label><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{['low', 'normal', 'high', 'urgent'].map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>Describe the issue</Label><Textarea rows={6} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
            <Button
              className="w-full"
              disabled={createTicket.isPending || !form.subject.trim() || !form.body.trim()}
              onClick={() =>
                createTicket.mutate(form, {
                  onSuccess: () => { setOpen(false); setForm({ subject: '', body: '', category: 'account', priority: 'normal' }); },
                })
              }
            >
              Submit ticket
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader><SheetTitle>{selected?.subject}</SheetTitle></SheetHeader>
          {selected && (
            <div className="space-y-4 mt-4">
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className={tone[selected.status] ?? ''}>{selected.status}</Badge>
                <Badge variant="outline" className="capitalize">{selected.priority}</Badge>
              </div>
              <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{selected.body}</div>
              {messages.map((m: any) => (
                <div key={m.id} className={`rounded-md p-3 text-sm ${m.is_staff ? 'bg-primary/10 ml-6' : 'bg-muted mr-6'}`}>
                  <p className="text-[11px] text-muted-foreground mb-1">
                    {m.is_staff ? 'Support team' : 'You'} · {new Date(m.created_at).toLocaleString()}
                  </p>
                  {m.body}
                </div>
              ))}
              {selected.status !== 'closed' && (
                <>
                  <Textarea placeholder="Add more details…" value={reply} onChange={(e) => setReply(e.target.value)} />
                  <Button
                    className="w-full"
                    disabled={sendMessage.isPending || !reply.trim()}
                    onClick={() => sendMessage.mutate({ ticketId: selected.id, body: reply }, { onSuccess: () => setReply('') })}
                  >
                    <Send className="w-4 h-4 mr-1" /> Send
                  </Button>
                </>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default HelpCenter;
