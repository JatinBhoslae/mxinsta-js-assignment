import React from 'react';
import { useAdminStaff, useAdminUserMutation, useAdminAuditLog } from '@/hooks/useAdmin';
import { useIsAdmin } from '@/hooks/useUserRole';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDistanceToNow } from 'date-fns';

export const StaffPanel: React.FC = () => {
  const isAdmin = useIsAdmin();
  const { data: staff, isLoading } = useAdminStaff();
  const { data: audit } = useAdminAuditLog();
  const { setRole } = useAdminUserMutation();

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h3 className="font-medium">Admins & moderators</h3>
          <p className="text-xs text-muted-foreground">Admin role must be granted directly in the database.</p>
        </div>
        {isLoading ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
        ) : (staff ?? []).length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No staff yet</Card>
        ) : (
          (staff ?? []).map((s) => (
            <Card key={`${s.user_id}-${s.role}`} className="p-3 flex items-center gap-3 flex-wrap">
              <Avatar className="w-9 h-9">
                <AvatarImage src={s.profile?.avatar_url ?? undefined} />
                <AvatarFallback>{s.profile?.username?.[0]?.toUpperCase() ?? '?'}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm">@{s.profile?.username ?? s.user_id.slice(0, 8)}</p>
                <p className="text-xs text-muted-foreground">Since {formatDistanceToNow(new Date(s.created_at), { addSuffix: true })}</p>
              </div>
              <Badge variant={s.role === 'admin' ? 'default' : 'secondary'} className="capitalize">{s.role}</Badge>
              {isAdmin && s.role === 'moderator' && (
                <Button size="sm" variant="outline" onClick={() => setRole.mutate({ user_id: s.user_id, role: 'moderator', grant: false })}>
                  Revoke
                </Button>
              )}
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-medium">Recent admin activity</h3>
        {!audit?.length ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No activity logged yet</Card>
        ) : (
          <Card className="p-0 divide-y">
            {audit.slice(0, 30).map((a: any) => (
              <div key={a.id} className="p-3 text-sm flex items-start gap-2 flex-wrap">
                <Badge variant="outline" className="text-[10px]">{a.action}</Badge>
                {a.target_type && (
                  <span className="text-xs font-mono text-muted-foreground break-all">{a.target_type}: {a.target_id}</span>
                )}
                <span className="text-xs text-muted-foreground ml-auto">
                  {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
};
