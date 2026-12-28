import React from 'react';
import { useFollowStatus, useToggleFollow } from '@/hooks/useFollows';
import { useFollowRequestStatus, useSendFollowRequest, useCancelFollowRequest } from '@/hooks/useFollowRequests';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

interface FollowButtonProps {
  targetUserId: string;
  isPrivate?: boolean;
  className?: string;
  variant?: 'default' | 'small';
}

const FollowButton: React.FC<FollowButtonProps> = ({ 
  targetUserId, 
  isPrivate = false,
  className,
  variant = 'default' 
}) => {
  const { user } = useAuth();
  const { data: isFollowing, isLoading: statusLoading } = useFollowStatus(targetUserId);
  const { data: pendingRequest, isLoading: requestLoading } = useFollowRequestStatus(targetUserId);
  const toggleFollow = useToggleFollow();
  const sendRequest = useSendFollowRequest();
  const cancelRequest = useCancelFollowRequest();

  // Don't show button for own profile or if not logged in
  if (!user?.id || user.id === targetUserId) return null;

  const handleClick = () => {
    if (isFollowing) {
      // Unfollow
      toggleFollow.mutate({ targetUserId, isFollowing: true });
    } else if (pendingRequest) {
      // Cancel pending request
      cancelRequest.mutate(targetUserId);
    } else if (isPrivate) {
      // Send follow request for private accounts
      sendRequest.mutate(targetUserId);
    } else {
      // Direct follow for public accounts
      toggleFollow.mutate({ targetUserId, isFollowing: false });
    }
  };

  const isLoading = statusLoading || requestLoading || toggleFollow.isPending || sendRequest.isPending || cancelRequest.isPending;

  const getButtonText = () => {
    if (isLoading) return '...';
    if (isFollowing) return 'Following';
    if (pendingRequest) return 'Requested';
    return 'Follow';
  };

  const getButtonStyle = () => {
    if (isFollowing || pendingRequest) {
      return 'bg-secondary text-foreground hover:bg-muted';
    }
    return 'bg-primary text-primary-foreground hover:bg-primary/90';
  };

  if (variant === 'small') {
    return (
      <button
        onClick={handleClick}
        disabled={isLoading}
        className={cn(
          'text-xs font-semibold',
          isFollowing || pendingRequest ? 'text-muted-foreground' : 'text-primary',
          className
        )}
      >
        {getButtonText()}
      </button>
    );
  }

  return (
    <button
      onClick={handleClick}
      disabled={isLoading}
      className={cn(
        'px-4 py-1.5 rounded-lg font-semibold text-sm active:scale-[0.97] transition-all duration-200',
        getButtonStyle(),
        isLoading && 'opacity-50',
        className
      )}
    >
      {getButtonText()}
    </button>
  );
};

export default FollowButton;
