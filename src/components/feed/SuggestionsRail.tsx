import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useSuggestedUsers, useToggleBlock } from '@/hooks/useBlock';
import { useFollowStatus, useToggleFollow } from '@/hooks/useFollows';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';

export const SuggestionsRail: React.FC = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { data: me } = useCurrentUserProfile();
  const { data: suggestions = [] } = useSuggestedUsers();
  const toggleFollow = useToggleFollow();

  return (
    <aside className="hidden xl:block w-[320px] shrink-0 pl-8 pt-10">
      {/* Current user */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/profile')}>
          <Avatar
            src={me?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email}`}
            alt={me?.username || 'me'}
            size="md"
            className="ring-1 ring-border rounded-full"
          />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">{me?.username || 'you'}</p>
          <p className="text-sm text-muted-foreground truncate">{me?.display_name || ''}</p>
        </div>
        <button
          onClick={() => signOut()}
          className="text-xs font-semibold text-primary hover:opacity-70 transition-opacity btn-press"
        >
          Switch
        </button>
      </div>

      <div className="flex items-center justify-between mb-3">
        <p className="text-eyebrow">Suggested for you</p>
        <button
          onClick={() => navigate('/explore')}
          className="text-xs text-muted-foreground hover:opacity-70 transition-opacity"
        >
          See All
        </button>
      </div>

      <div className="space-y-2">
        {suggestions.slice(0, 5).map((p) => (
          <SuggestionItem key={p.user_id} user={p} onFollow={toggleFollow} />
        ))}
      </div>

      <p className="text-xs text-muted-foreground mt-8 leading-relaxed">
        About · Help · Press · API · Jobs · Privacy · Terms · Locations · Language · Verified
      </p>
      <p className="text-xs text-muted-foreground mt-4 uppercase tracking-wider">
        © {new Date().getFullYear()} MXInsta
      </p>
    </aside>
  );
};

const SuggestionItem: React.FC<{
  user: any;
  onFollow: ReturnType<typeof useToggleFollow>;
}> = ({ user, onFollow }) => {
  const navigate = useNavigate();
  const { data: isFollowing } = useFollowStatus(user.user_id);

  return (
    <div className="w-full flex items-center gap-3 rounded-md transition-colors duration-150 hover:bg-secondary/60 py-1.5 px-1">
      <button onClick={() => navigate(`/profile/${user.user_id}`)}>
        <Avatar
          src={user.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`}
          alt={user.username}
          size="sm"
          className="ring-1 ring-border rounded-full"
        />
      </button>
      <div className="flex-1 min-w-0 text-left">
        <button onClick={() => navigate(`/profile/${user.user_id}`)} className="flex items-center gap-1">
          <p className="font-semibold text-sm truncate">{user.username}</p>
          {user.is_verified && <VerifiedBadge className="w-3 h-3" />}
        </button>
        <p className="text-xs text-muted-foreground truncate">
          {user.mutual_count > 0
            ? `Followed by ${user.mutual_count} ${user.mutual_count === 1 ? 'person' : 'people'} you follow`
            : 'Suggested for you'}
        </p>
      </div>
      <button
        onClick={() => onFollow.mutate({ targetUserId: user.user_id, isFollowing: !!isFollowing })}
        className="text-xs font-semibold text-primary hover:opacity-70 transition-opacity btn-press"
      >
        {isFollowing ? 'Following' : 'Follow'}
      </button>
    </div>
  );
};
