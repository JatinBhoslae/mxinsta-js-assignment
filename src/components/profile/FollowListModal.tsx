import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { useFollowers, useFollowing } from '@/hooks/useFollows';
import FollowButton from '@/components/profile/FollowButton';

interface FollowListModalProps {
  open: boolean;
  onClose: () => void;
  type: 'followers' | 'following';
  userId: string | undefined;
  title?: string;
}

const FollowListModal: React.FC<FollowListModalProps> = ({ open, onClose, type, userId, title }) => {
  const navigate = useNavigate();
  const followersQuery = useFollowers(type === 'followers' ? userId : undefined);
  const followingQuery = useFollowing(type === 'following' ? userId : undefined);
  const query = type === 'followers' ? followersQuery : followingQuery;
  const users = query.data || [];

  const handleSelect = (targetUserId: string) => {
    onClose();
    navigate(`/profile/${targetUserId}`);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title || (type === 'followers' ? 'Followers' : 'Following')}</DialogTitle>
        </DialogHeader>
        <div className="max-h-96 overflow-y-auto -mx-1">
          {query.isLoading ? (
            <div className="flex justify-center py-8">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              {type === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {users.map((u: any) => (
                <div key={u.user_id} className="flex items-center gap-3 py-2.5">
                  <button
                    onClick={() => handleSelect(u.user_id)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <Avatar src={u.avatar_url || undefined} alt={u.username} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-semibold text-sm truncate">{u.username}</span>
                        {u.is_verified && <VerifiedBadge className="w-3 h-3" />}
                      </div>
                      {u.display_name && (
                        <p className="text-xs text-muted-foreground truncate">{u.display_name}</p>
                      )}
                    </div>
                  </button>
                  <FollowButton
                    targetUserId={u.user_id}
                    isPrivate={u.is_private}
                    variant="small"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FollowListModal;