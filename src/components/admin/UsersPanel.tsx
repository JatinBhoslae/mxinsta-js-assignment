import React, { useState } from 'react';
import { useAdminUsers, useAdminUserMutation, type AdminUser } from '@/hooks/useAdmin';
import { useIsAdmin } from '@/hooks/useUserRole';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';
import { CheckCircle2, ShieldOff, ShieldCheck, Lock, LockOpen, Trash2, UserCog, Search } from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { formatDistanceToNow } from 'date-fns';
import { useDebounce } from '@/hooks/useDebounce';
import { Skeleton } from '@/components/ui/skeleton';

export const UsersPanel: React.FC = () => {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const debounced = useDebounce(search, 300);
  const { data, isLoading } = useAdminUsers(debounced, offset);
  const { updateProfile, setRole, deleteUser } = useAdminUserMutation();
  const isAdmin = useIsAdmin(); // includes mods; we need strict admin
  const [confirmDel, setConfirmDel] = useState<AdminUser | null>(null);
  const demoMode = useDemoMode();

  const users = data?.users ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setOffset(0); }}
          placeholder="Search by username or display name…"
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div>
      ) : users.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">No users</Card>
      ) : (
        users.map((u) => {
          const isStaffAdmin = u.roles.includes('admin');
          return (
            <Card key={u.id} className="p-3">
              <div className="flex items-start gap-3 flex-wrap">
                <Avatar className="w-10 h-10">
                  <AvatarImage src={u.avatar_url ?? undefined} />
                  <AvatarFallback>{u.username?.[0]?.toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium truncate">@{u.username}</p>
                    {u.is_verified && <CheckCircle2 className="w-4 h-4 text-primary" />}
                    {u.is_private && <Lock className="w-3 h-3 text-muted-foreground" />}
                    {u.is_suspended && <Badge variant="destructive" className="text-[10px]">Suspended</Badge>}
                    {isStaffAdmin && <Badge className="text-[10px]">Admin</Badge>}
                    {u.roles.includes('moderator') && <Badge variant="secondary" className="text-[10px]">Mod</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {u.display_name} · {u.email ?? '—'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {u.posts_count ?? 0} posts · {u.followers_count ?? 0} followers · joined {formatDistanceToNow(new Date(u.created_at), { addSuffix: true })}
                  </p>
                </div>
                <div className="flex gap-1 flex-wrap">
                  <Button size="sm" variant="outline" onClick={() => updateProfile.mutate({ user_id: u.user_id, patch: { is_verified: !u.is_verified } })}>
                    {u.is_verified ? 'Unverify' : 'Verify'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => updateProfile.mutate({ user_id: u.user_id, patch: { is_private: !u.is_private } })}>
                    {u.is_private ? <LockOpen className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  </Button>
                  <Button
                    size="sm"
                    variant={u.is_suspended ? 'outline' : 'secondary'}
                    onClick={() => updateProfile.mutate({ user_id: u.user_id, patch: { is_suspended: !u.is_suspended } })}
                    disabled={isStaffAdmin}
                    title={isStaffAdmin ? 'Cannot suspend an admin' : undefined}
                  >
                    {u.is_suspended ? <ShieldCheck className="w-3 h-3 mr-1" /> : <ShieldOff className="w-3 h-3 mr-1" />}
                    {u.is_suspended ? 'Unsuspend' : 'Suspend'}
                  </Button>
                  {isAdmin && !isStaffAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRole.mutate({ user_id: u.user_id, role: 'moderator', grant: !u.roles.includes('moderator') })}
                    >
                      <UserCog className="w-3 h-3 mr-1" />
                      {u.roles.includes('moderator') ? 'Revoke mod' : 'Make mod'}
                    </Button>
                  )}
                  {isAdmin && !isStaffAdmin && (
                    <Button size="sm" variant="destructive" disabled={demoMode} title={demoMode ? DEMO_DELETE_MESSAGE : undefined} onClick={() => setConfirmDel(u)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })
      )}

      <div className="flex items-center justify-between gap-2 pt-2">
        <span className="text-xs text-muted-foreground">
          {total === 0 ? 0 : offset + 1}-{Math.min(offset + 50, total)} of {total}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Prev</Button>
          <Button size="sm" variant="outline" disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>Next</Button>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmDel}
        onOpenChange={(o) => !o && setConfirmDel(null)}
        title={confirmDel ? `Delete @${confirmDel.username}?` : 'Delete user?'}
        description="This permanently deletes the auth user and cascades their profile data. This cannot be undone."
        confirmLabel="Delete user"
        destructive
        onConfirm={() => confirmDel && deleteUser.mutate({ user_id: confirmDel.user_id })}
      />
    </div>
  );
};
