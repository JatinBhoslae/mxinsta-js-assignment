import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { adminAction } from '@/hooks/useAdmin';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';
import { Flag, MessageSquare, MessageSquareOff, Search, Trash2 } from 'lucide-react';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';

type Filters = {
  content_type: 'post' | 'reel';
  search: string;
  comments: 'all' | 'enabled' | 'disabled';
  only_reported: boolean;
};

// Flat row from the `content` dataset (routes/admin.ts): posts.* plus the
// joined username/avatar_url/display_name and a report_count aggregate.
type ContentRow = {
  id: string;
  caption: string | null;
  comments_disabled: boolean;
  likes_count?: number;
  comments_count?: number;
  views_count?: number;
  video_url?: string | null;
  created_at: string;
  username?: string | null;
  avatar_url?: string | null;
  display_name?: string | null;
  report_count?: string | number;
};

export const ContentPanel: React.FC = () => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const demoMode = useDemoMode();
  const [filters, setFilters] = useState<Filters>({ content_type: 'post', search: '', comments: 'all', only_reported: false });
  const [searchDraft, setSearchDraft] = useState('');
  const [confirm, setConfirm] = useState<null | { title: string; description: string; label: string; run: () => void }>(null);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['admin-content', JSON.stringify(filters)],
    queryFn: async () => {
      const { data, error } = await api.functions.invoke('admin-data', {
        method: 'POST',
        body: { dataset: 'content', ...filters, limit: 100 },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      return data as any;
    },
  });

  // The server dataset answers `{ posts }` with FLAT rows (username/avatar_url/
  // display_name/report_count columns — routes/admin.ts dataset==='content'),
  // not the nested `{ items, author, reports }` shape the panel was written
  // against. Map once here; `kind` has no server column so derive it from
  // video_url. The content dataset ignores search/comments/reported filters,
  // so apply them client-side.
  const items = React.useMemo(() => {
    const rows = (data?.posts ?? data?.items ?? []) as ContentRow[];
    return rows
      .map((p) => ({
        ...p,
        kind: p.video_url ? 'reel' : 'post',
        author: { username: p.username, avatar_url: p.avatar_url, display_name: p.display_name },
        reports: { open: Number(p.report_count ?? 0), total: Number(p.report_count ?? 0) },
      }))
      .filter((p) => {
        if (p.kind !== filters.content_type) return false;
        if (filters.comments === 'enabled' && p.comments_disabled) return false;
        if (filters.comments === 'disabled' && !p.comments_disabled) return false;
        if (filters.only_reported && !(p.reports.open > 0)) return false;
        if (filters.search) {
          const q = filters.search.toLowerCase();
          if (!(String(p.caption ?? '')).toLowerCase().includes(q)) return false;
        }
        return true;
      });
  }, [data, filters]);

  const mutate = useMutation({
    mutationFn: (body: Record<string, any>) => adminAction(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-content'] });
      qc.invalidateQueries({ queryKey: ['admin-moderation'] });
      toast({ title: 'Content updated' });
    },
    onError: (e: any) => toast({ title: 'Action failed', description: e.message, variant: 'destructive' }),
  });

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-3">
      <Card className="p-3 flex gap-2 flex-wrap items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search captions…"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && set({ search: searchDraft })}
          />
        </div>
        <Select value={filters.content_type} onValueChange={(v: any) => set({ content_type: v })}>
          <SelectTrigger className="h-9 w-[120px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="post">Posts</SelectItem>
            <SelectItem value="reel">Reels</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.comments} onValueChange={(v: any) => set({ comments: v })}>
          <SelectTrigger className="h-9 w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All comments</SelectItem>
            <SelectItem value="enabled">Comments on</SelectItem>
            <SelectItem value="disabled">Comments off</SelectItem>
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant={filters.only_reported ? 'default' : 'outline'}
          onClick={() => set({ only_reported: !filters.only_reported })}
        >
          <Flag className="w-4 h-4 mr-1" /> Reported only
        </Button>
        <Button size="sm" variant="outline" onClick={() => set({ search: searchDraft })}>Search</Button>
      </Card>

      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">No content matches these filters.</Card>
      ) : (
        <div className={`space-y-2 ${isFetching ? 'opacity-70' : ''}`}>
          {items.map((p) => (
            <Card key={p.id} className="p-4 animate-fade-in">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <Avatar className="w-6 h-6">
                      <AvatarImage src={p.author?.avatar_url ?? undefined} alt={p.author?.username ?? 'user'} />
                      <AvatarFallback className="text-[10px]">{(p.author?.username ?? '?').slice(0, 2)}</AvatarFallback>
                    </Avatar>
                    <span className="text-xs text-muted-foreground">@{p.author?.username ?? 'unknown'}</span>
                    {p.reports.open > 0 && (
                      <Badge variant="destructive" className="text-[10px]">{p.reports.open} open report{p.reports.open > 1 ? 's' : ''}</Badge>
                    )}
                    {p.reports.total > 0 && p.reports.open === 0 && (
                      <Badge variant="secondary" className="text-[10px]">{p.reports.total} past report{p.reports.total > 1 ? 's' : ''}</Badge>
                    )}
                    {p.comments_disabled && <Badge variant="secondary" className="text-[10px]">comments off</Badge>}
                  </div>
                  <p className="text-sm font-medium truncate">{p.caption || '(no caption)'}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {p.likes_count ?? 0} likes · {p.kind === 'reel' ? `${p.views_count ?? 0} views` : `${p.comments_count ?? 0} comments`} ·{' '}
                    {formatDistanceToNow(new Date(p.created_at), { addSuffix: true })}
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      // toggle_comments expects { post_id, disabled } (routes/admin.ts).
                      mutate.mutate({ action: 'toggle_comments', post_id: p.id, disabled: !p.comments_disabled })
                    }
                  >
                    {p.comments_disabled ? <><MessageSquare className="w-4 h-4 mr-1" /> Enable comments</> : <><MessageSquareOff className="w-4 h-4 mr-1" /> Disable comments</>}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={demoMode}
                    title={demoMode ? DEMO_DELETE_MESSAGE : undefined}
                    onClick={() =>
                      setConfirm({
                        title: `Delete this ${p.kind}?`,
                        description: 'The content is removed for everyone. This cannot be undone.',
                        label: `Delete ${p.kind}`,
                        // delete_content expects { target_type, target_id } (routes/admin.ts).
                        run: () => mutate.mutate({ action: 'delete_content', target_type: p.kind, target_id: p.id }),
                      })
                    }
                  >
                    <Trash2 className="w-4 h-4 mr-1" /> Delete
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description ?? ''}
        confirmLabel={confirm?.label ?? 'Confirm'}
        destructive
        onConfirm={() => {
          confirm?.run();
          setConfirm(null);
        }}
      />
    </div>
  );
};
