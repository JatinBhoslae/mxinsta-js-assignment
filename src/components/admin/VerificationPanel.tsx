import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Check, X, Search, ExternalLink, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import { adminAction, useAdminVerification } from '@/hooks/useAdmin';

const statusTone: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-600',
  approved: 'bg-emerald-500/15 text-emerald-600',
  rejected: 'bg-destructive/15 text-destructive',
};

export const VerificationPanel: React.FC = () => {
  const { data, isLoading } = useAdminVerification();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('pending');
  const [selected, setSelected] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const requests = useMemo(() => {
    const list = (data?.requests ?? []) as any[];
    return list.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        (r.full_name ?? '').toLowerCase().includes(q) ||
        (r.category ?? '').toLowerCase().includes(q) ||
        (r.username ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, status, search]);

  // The server answers `{ requests }` with FLAT rows (username/avatar_url joined
  // from profiles — routes/admin.ts dataset==='verification'); there is no
  // `counts` or `verifiedUsers` payload. Derive everything client-side.
  const allRequests = useMemo(() => (data?.requests ?? []) as any[], [data]);
  const counts = useMemo(
    () => ({
      pending: allRequests.filter((r) => r.status === 'pending').length,
      approved: allRequests.filter((r) => r.status === 'approved').length,
      rejected: allRequests.filter((r) => r.status === 'rejected').length,
    }),
    [allRequests],
  );
  const verifiedUsers = useMemo(
    () => Array.from(new Map(allRequests.filter((r) => r.status === 'approved').map((r) => [r.user_id, r])).values()),
    [allRequests],
  );

  const decide = async (id: string, decision: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await adminAction({ action: 'review_verification', id, status: decision, review_notes: note || null });
      toast({ title: decision === 'approved' ? 'Verification approved' : 'Verification rejected' });
      setSelected(null);
      setNote('');
      qc.invalidateQueries({ queryKey: ['admin-verification'] });
    } catch (e: any) {
      toast({ title: 'Action failed', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (userId: string) => {
    try {
      await adminAction({ action: 'set_verified', id: userId, is_verified: false });
      toast({ title: 'Badge revoked' });
      qc.invalidateQueries({ queryKey: ['admin-verification'] });
    } catch (e: any) {
      toast({ title: 'Action failed', description: e.message, variant: 'destructive' });
    }
  };

  // counts (derived above) replaced the old `data?.counts` read: the server
  // dataset only returns `{ requests }`. "Verified accounts" = distinct users
  // with an approved request.

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Pending review', value: counts.pending, icon: BadgeCheck },
          { label: 'Approved', value: counts.approved, icon: Check },
          { label: 'Rejected', value: counts.rejected, icon: X },
          { label: 'Verified accounts', value: verifiedUsers.length, icon: ShieldCheck },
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

      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests">Requests</TabsTrigger>
          <TabsTrigger value="verified">Verified accounts</TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search name, username or category" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {['pending', 'approved', 'rejected', 'all'].map((s) => (
              <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} className="capitalize" onClick={() => setStatus(s)}>
                {s}
              </Button>
            ))}
          </div>

          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {isLoading && <p className="p-6 text-sm text-muted-foreground">Loading requests…</p>}
              {!isLoading && !requests.length && <p className="p-6 text-sm text-muted-foreground">No requests in this view.</p>}
              {requests.map((r) => (
                <button
                  key={r.id}
                  onClick={() => { setSelected(r); setNote(r.review_notes ?? ''); }}
                  className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/50 transition-colors"
                >
                  <Avatar className="w-10 h-10">
                    <AvatarImage src={r.avatar_url ?? undefined} />
                    <AvatarFallback>{(r.full_name || r.username || '?')[0]}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">
                      {r.full_name || r.username} <span className="text-muted-foreground">@{r.username ?? 'unknown'}</span>
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{r.category || 'general'} · {new Date(r.created_at).toLocaleDateString()}</p>
                  </div>
                  <Badge className={statusTone[r.status] ?? ''} variant="secondary">{r.status}</Badge>
                </button>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="verified" className="mt-3">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Verified accounts</CardTitle></CardHeader>
            <CardContent className="p-0 divide-y divide-border">
              {verifiedUsers.map((u) => (
                <div key={u.user_id} className="flex items-center gap-3 p-4">
                  <Avatar className="w-9 h-9">
                    <AvatarImage src={u.avatar_url ?? undefined} />
                    <AvatarFallback>{u.username?.[0]}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate flex items-center gap-1">
                      {u.username} <BadgeCheck className="w-4 h-4 text-primary" />
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Approved {new Date(u.reviewed_at ?? u.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => revoke(u.user_id)}>Revoke</Button>
                </div>
              ))}
              {verifiedUsers.length === 0 && <p className="p-6 text-sm text-muted-foreground">No verified accounts yet.</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader><SheetTitle>Verification review</SheetTitle></SheetHeader>
          {selected && (
            <div className="space-y-4 mt-4">
              <div className="flex items-center gap-3">
                <Avatar className="w-12 h-12">
                  <AvatarImage src={selected.avatar_url ?? undefined} />
                  <AvatarFallback>{(selected.full_name || selected.username || '?')[0]}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium">{selected.full_name || selected.username}</p>
                  <p className="text-sm text-muted-foreground">@{selected.username}</p>
                </div>
              </div>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-muted-foreground">Known as</dt><dd>{selected.known_as || '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Category</dt><dd>{selected.category}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Country</dt><dd>{selected.country || '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Submitted</dt><dd>{new Date(selected.created_at).toLocaleString()}</dd></div>
              </dl>
              {selected.notes && <p className="text-sm bg-muted rounded-md p-3">{selected.notes}</p>}
              {!!(selected.links ?? []).length && (
                <div className="space-y-1">
                  <p className="text-xs uppercase text-muted-foreground">Reference links</p>
                  {selected.links.map((l: string) => (
                    <a key={l} href={l} target="_blank" rel="noreferrer" className="text-sm text-primary flex items-center gap-1 truncate">
                      <ExternalLink className="w-3 h-3" /> {l}
                    </a>
                  ))}
                </div>
              )}
              <Textarea placeholder="Review notes (shared with the applicant)" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex gap-2">
                <Button className="flex-1" disabled={busy} onClick={() => decide(selected.id, 'approved')}>
                  <Check className="w-4 h-4 mr-1" /> Approve
                </Button>
                <Button className="flex-1" variant="destructive" disabled={busy} onClick={() => decide(selected.id, 'rejected')}>
                  <X className="w-4 h-4 mr-1" /> Reject
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};
