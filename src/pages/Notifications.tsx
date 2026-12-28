import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeftIcon, VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { useNotifications, NotificationWithDetails } from '@/hooks/useNotifications';
import { useAuth } from '@/contexts/AuthContext';
import { Heart } from 'lucide-react';
import {
  usePendingFollowRequests,
  useRespondToFollowRequest,
} from '@/hooks/useFollowRequests';
import { PageHeader } from '@/components/layout/PageHeader';

// ---- Types ----

type GroupedItem =
  | { kind: 'single'; notification: NotificationWithDetails }
  | {
      kind: 'group';
      type: 'like' | 'follow';
      notifications: NotificationWithDetails[];
    };

// ---- Grouping logic ----

// Group consecutive like notifications on the same post, and consecutive
// follow notifications, just like Instagram does. Comments, mentions, and
// scheduled notifications stay individual.
const groupNotifications = (notifications: NotificationWithDetails[]): GroupedItem[] => {
  const result: GroupedItem[] = [];
  let i = 0;

  while (i < notifications.length) {
    const current = notifications[i];

    if (current.type === 'like' || current.type === 'follow') {
      const group: NotificationWithDetails[] = [current];
      let j = i + 1;

      while (j < notifications.length && notifications[j].type === current.type) {
        // For likes, only group notifications on the same post.
        if (current.type === 'like' && notifications[j].post_id !== current.post_id) {
          break;
        }
        group.push(notifications[j]);
        j++;
      }

      if (group.length > 1) {
        result.push({ kind: 'group', type: current.type, notifications: group });
      } else {
        result.push({ kind: 'single', notification: current });
      }
      i = j;
    } else {
      result.push({ kind: 'single', notification: current });
      i++;
    }
  }

  return result;
};

// ---- Component ----

const Notifications = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notifications, isLoading, markAsRead } = useNotifications();
  const respondToFollowRequest = useRespondToFollowRequest();
  const { data: pendingRequests = [] } = usePendingFollowRequests();

  // Track follow-request notifications that have been handled locally so the
  // UI updates immediately even before the notifications query refetches.
  const [handledRequestActors, setHandledRequestActors] = useState<Set<string>>(new Set());

  // Map requester_id -> follow request id so we can approve/reject from a
  // follow_request notification (which only carries actor_id).
  const requestByActor = useMemo(() => {
    const map = new Map<string, string>();
    pendingRequests.forEach((req) => {
      map.set(req.requester_id, req.id);
    });
    return map;
  }, [pendingRequests]);

  const isToday = (dateStr: string) =>
    new Date(dateStr).toDateString() === new Date().toDateString();

  const todayNotifications = notifications.filter((n) => isToday(n.created_at));
  const earlierNotifications = notifications.filter((n) => !isToday(n.created_at));

  const todayGroups = useMemo(() => groupNotifications(todayNotifications), [todayNotifications]);
  const earlierGroups = useMemo(() => groupNotifications(earlierNotifications), [earlierNotifications]);

  const getNotificationText = (notification: NotificationWithDetails) => {
    switch (notification.type) {
      case 'follow':
        return 'started following you.';
      case 'follow_request':
        return 'requested to follow you.';
      case 'like':
        return 'liked your post.';
      case 'comment':
        return `commented: ${notification.comment?.text?.slice(0, 50)}${(notification.comment?.text?.length || 0) > 50 ? '...' : ''}`;
      case 'scheduled_published':
        return 'Your scheduled post has been published!';
      case 'scheduled_failed':
        return 'Your scheduled post failed to publish after multiple attempts.';
      default:
        return '';
    }
  };

  const handleNotificationClick = (notification: NotificationWithDetails) => {
    if (!notification.is_read) {
      markAsRead(notification.id);
    }

    if (notification.type === 'follow' || notification.type === 'follow_request') {
      navigate(`/profile/${notification.actor_id}`);
    } else if (notification.post_id) {
      navigate(`/post/${notification.post_id}`);
    }
  };

  const handleConfirmRequest = (e: React.MouseEvent, notification: NotificationWithDetails) => {
    e.stopPropagation();
    const requestId = requestByActor.get(notification.actor_id);
    if (!requestId) return;
    setHandledRequestActors((prev) => new Set(prev).add(notification.actor_id));
    respondToFollowRequest.mutate({
      requestId,
      requesterId: notification.actor_id,
      action: 'approve',
    });
  };

  const handleDeleteRequest = (e: React.MouseEvent, notification: NotificationWithDetails) => {
    e.stopPropagation();
    const requestId = requestByActor.get(notification.actor_id);
    if (!requestId) return;
    setHandledRequestActors((prev) => new Set(prev).add(notification.actor_id));
    respondToFollowRequest.mutate({
      requestId,
      requesterId: notification.actor_id,
      action: 'reject',
    });
  };

  // ---- Render helpers ----

  const renderAvatar = (notification: NotificationWithDetails) => (
    <Avatar
      src={notification.actor.avatar_url || ''}
      alt={notification.actor.username}
      size="md"
      className="ring-1 ring-border"
    />
  );

  const renderGroupedAvatar = (group: Extract<GroupedItem, { kind: 'group' }>) => {
    const first = group.notifications[0];
    const second = group.notifications[1];
    const extraCount = group.notifications.length - 1;

    return (
      <div className="relative w-11 h-11 shrink-0">
        {second && (
          <Avatar
            src={second.actor.avatar_url || ''}
            alt={second.actor.username}
            size="sm"
            className="absolute top-0 right-0 ring-1 ring-border opacity-70"
          />
        )}
        <Avatar
          src={first.actor.avatar_url || ''}
          alt={first.actor.username}
          size="md"
          className="ring-1 ring-border relative z-10"
        />
        {extraCount > 1 && (
          <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-background flex items-center justify-center border border-border animate-scale-in z-20">
            <span className="text-[10px] font-semibold leading-none tabular-nums">+{extraCount}</span>
          </div>
        )}
      </div>
    );
  };

  const renderNotification = (notification: NotificationWithDetails) => {
    const isScheduledNotification =
      notification.type === 'scheduled_published' || notification.type === 'scheduled_failed';

    // Hide follow-request notifications that have already been handled.
    if (notification.type === 'follow_request' && handledRequestActors.has(notification.actor_id)) {
      return null;
    }

    const isFollowRequest = notification.type === 'follow_request';

    return (
      <div
        key={notification.id}
        onClick={() => handleNotificationClick(notification)}
        className={cn(
          'flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors duration-150',
          !notification.is_read && 'bg-primary/5'
        )}
      >
        {isScheduledNotification ? (
          <div
            className={cn(
              'w-11 h-11 rounded-full flex items-center justify-center shrink-0',
              notification.type === 'scheduled_published' ? 'bg-green-500/20' : 'bg-destructive/20'
            )}
          >
            {notification.type === 'scheduled_published' ? (
              <svg className="w-6 h-6 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            ) : (
              <svg className="w-6 h-6 text-destructive" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            )}
          </div>
        ) : (
          renderAvatar(notification)
        )}

        <div className="flex-1 min-w-0">
          <p className="text-sm">
            {!isScheduledNotification && (
              <>
                <span className="font-semibold">{notification.actor.username}</span>
                {notification.actor.is_verified && (
                  <VerifiedBadge className="inline-block w-4 h-4 ml-1 align-middle" />
                )}{' '}
              </>
            )}
            {getNotificationText(notification)}{' '}
            <span className="text-muted-foreground">
              {formatDistanceToNow(new Date(notification.created_at), { addSuffix: false })}
            </span>
            {!notification.is_read && (
              <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse-dot ml-1.5 align-middle" />
            )}
          </p>
        </div>

        {/* Follow request approval UI */}
        {isFollowRequest && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground active:scale-[0.97] transition-transform duration-100"
              onClick={(e) => handleConfirmRequest(e, notification)}
              disabled={respondToFollowRequest.isPending}
            >
              Confirm
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="bg-secondary text-foreground active:scale-[0.97] transition-transform duration-100"
              onClick={(e) => handleDeleteRequest(e, notification)}
              disabled={respondToFollowRequest.isPending}
            >
              Delete
            </Button>
          </div>
        )}

        {/* Follow button for accepted follows */}
        {notification.type === 'follow' && (
          <button className="text-primary text-xs font-semibold btn-press shrink-0">
            Follow
          </button>
        )}

        {/* Post thumbnail */}
        {notification.post && notification.post.images.length > 0 && (
          <img
            src={notification.post.images[0]}
            alt="Post"
            className="w-10 h-10 object-cover rounded shrink-0"
          />
        )}
      </div>
    );
  };

  const renderGroupedNotification = (group: Extract<GroupedItem, { kind: 'group' }>) => {
    const first = group.notifications[0];
    const extraCount = group.notifications.length - 1;
    const post = first.post;

    const text =
      group.type === 'like'
        ? `and ${extraCount} other${extraCount > 1 ? 's' : ''} liked your post.`
        : `and ${extraCount} other${extraCount > 1 ? 's' : ''} started following you.`;

    const handleClick = () => {
      // Mark all grouped notifications as read
      group.notifications.forEach((n) => {
        if (!n.is_read) markAsRead(n.id);
      });
      if (group.type === 'follow') {
        navigate(`/profile/${first.actor_id}`);
      } else if (first.post_id) {
        navigate(`/post/${first.post_id}`);
      }
    };

    return (
      <div
        key={`group-${first.id}`}
        onClick={handleClick}
        className={cn(
          'flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30 transition-colors duration-150',
          group.notifications.some((n) => !n.is_read) && 'bg-primary/5'
        )}
      >
        {renderGroupedAvatar(group)}

        <div className="flex-1 min-w-0">
          <p className="text-sm">
            <span className="font-semibold">{first.actor.username}</span>
            {first.actor.is_verified && (
              <VerifiedBadge className="inline-block w-4 h-4 ml-1 align-middle" />
            )}{' '}
            {text}{' '}
            <span className="text-muted-foreground">
              {formatDistanceToNow(new Date(first.created_at), { addSuffix: false })}
            </span>
            {group.notifications.some((n) => !n.is_read) && (
              <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse-dot ml-1.5 align-middle" />
            )}
          </p>
        </div>

        {post && post.images.length > 0 && (
          <img
            src={post.images[0]}
            alt="Post"
            className="w-10 h-10 object-cover rounded shrink-0"
          />
        )}
      </div>
    );
  };

  const renderItem = (item: GroupedItem) => {
    if (item.kind === 'group') {
      return renderGroupedNotification(item);
    }
    return renderNotification(item.notification);
  };

  const renderSkeleton = () => (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="w-11 h-11 rounded-full skeleton-premium shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-3.5 w-3/4 skeleton-premium rounded-full" />
        <div className="h-3 w-1/2 skeleton-premium rounded-full" />
      </div>
    </div>
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Please log in to view notifications.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <PageHeader title="Notifications" back />

      {/* Follow requests */}
      <button
        onClick={() => navigate('/profile')}
        className="w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50 border-b border-border"
      >
        <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center">
          <svg
            className="w-6 h-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </div>
        <div className="flex-1 text-left">
          <span className="font-semibold">Follow requests</span>
          <p className="text-sm text-muted-foreground">Approve or ignore requests</p>
        </div>
      </button>

      {isLoading ? (
        <div>
          {[...Array(5)].map((_, i) => (
            <React.Fragment key={i}>{renderSkeleton()}</React.Fragment>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Heart className="w-7 h-7" />
          </div>
          <p className="empty-state-title">No Notifications</p>
          <p className="empty-state-description">
            When someone interacts with you, you'll see it here.
          </p>
        </div>
      ) : (
        <>
          {/* New (today's) notifications */}
          {todayGroups.length > 0 && (
            <div>
              <div className="text-eyebrow px-4 py-2">
                New
              </div>
              {todayGroups.map(renderItem)}
            </div>
          )}

          {/* Earlier notifications */}
          {earlierGroups.length > 0 && (
            <div>
              <div className="text-eyebrow px-4 py-2">
                Earlier
              </div>
              {earlierGroups.map(renderItem)}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Notifications;
