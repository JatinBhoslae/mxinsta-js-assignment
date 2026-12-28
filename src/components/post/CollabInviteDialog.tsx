import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSearchProfiles, type Profile } from '@/hooks/useProfile';
import { useDebounce } from '@/hooks/useDebounce';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import { Check, Loader2, Search, UserPlus } from 'lucide-react';

interface CollabInviteDialogProps {
  /** Post to invite collaborators to. Null disables inviting. */
  postId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Collaborator user ids that already have a pending/accepted invite. */
  invited?: string[];
}

/**
 * Instagram-style "Invite collaborators" dialog for a published post.
 * Searches profiles by username/display name and inserts pending rows
 * into post_collaborators for each invited user.
 */
const CollabInviteDialog = ({ postId, open, onOpenChange, invited = [] }: CollabInviteDialogProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [sessionInvited, setSessionInvited] = useState<Set<string>>(new Set());
  const [pendingId, setPendingId] = useState<string | null>(null);

  const debouncedSearch = useDebounce(search, 300);
  const { data: profiles = [], isLoading } = useSearchProfiles(debouncedSearch);

  const invitedIds = useMemo(
    () => new Set([...invited, ...sessionInvited]),
    [invited, sessionInvited]
  );

  // Clear stale search text whenever the dialog opens
  useEffect(() => {
    if (open) setSearch('');
  }, [open]);

  // Reset session invites when inviting for a different post
  useEffect(() => {
    setSessionInvited(new Set());
  }, [postId]);

  if (!user) return null;

  const results = profiles.filter((p) => p.user_id !== user.id);

  const handleInvite = async (profile: Profile) => {
    if (!postId || pendingId !== null || invitedIds.has(profile.user_id)) return;

    setPendingId(profile.user_id);
    try {
      const { error } = await api
        .from('post_collaborators')
        .insert({
          post_id: postId,
          collaborator_id: profile.user_id,
          inviter_id: user.id,
          status: 'pending',
        })
        .select()
        .single();

      if (error) throw error;
      setSessionInvited((prev) => new Set(prev).add(profile.user_id));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send invite.';
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-0 animate-scale-in">
        <DialogHeader className="p-4 border-b border-border">
          <DialogTitle className="text-base font-semibold text-center">
            Invite collaborators
          </DialogTitle>
        </DialogHeader>

        {!postId ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Publish your post first to invite collaborators.
          </p>
        ) : (
          <>
            <div className="px-4 pt-4 pb-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search people..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                  autoFocus
                />
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto px-2 pb-4">
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : results.length > 0 ? (
                <div className="space-y-1">
                  {results.map((profile) => {
                    const isInvited = invitedIds.has(profile.user_id);
                    const isPending = pendingId === profile.user_id;
                    return (
                      <div
                        key={profile.user_id}
                        className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-muted/50"
                      >
                        <Avatar
                          src={profile.avatar_url || undefined}
                          alt={profile.username}
                          size="sm"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="font-semibold text-sm truncate">
                              {profile.username}
                            </span>
                            {profile.is_verified && <VerifiedBadge className="w-3 h-3" />}
                          </div>
                          <span className="block text-sm text-muted-foreground truncate">
                            {profile.display_name}
                          </span>
                        </div>
                        <Button
                          size="sm"
                          variant={isInvited ? 'outline' : 'default'}
                          disabled={isInvited || isPending}
                          onClick={() => handleInvite(profile)}
                        >
                          {isPending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isInvited ? (
                            <Check className="w-4 h-4 mr-1" />
                          ) : (
                            <UserPlus className="w-4 h-4 mr-1" />
                          )}
                          {isInvited ? 'Invited' : 'Invite'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  {search ? 'No accounts found.' : 'Search for people to invite.'}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default CollabInviteDialog;
