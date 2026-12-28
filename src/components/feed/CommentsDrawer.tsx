import React, { useState, useMemo, useCallback } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useComments, CommentWithProfile } from '@/hooks/useComments';
import { useReelComments } from '@/hooks/useReels';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatDistanceToNow } from 'date-fns';
import { HeartIcon, VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Send, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import TranslateButton from '@/components/post/TranslateButton';

interface CommentsDrawerProps {
  postId: string;
  isOpen: boolean;
  onClose: () => void;
  type?: 'post' | 'reel';
}

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  postId,
  isOpen,
  onClose,
  type = 'post',
}) => {
  const { user } = useAuth();
  const { data: profile } = useCurrentUserProfile();
  const postComments = useComments(postId, type);
  const reelComments = useReelComments(postId);

  const comments = type === 'reel' ? reelComments.comments : postComments.comments;
  const isLoading = type === 'reel' ? reelComments.isLoading : postComments.isLoading;
  const addComment = type === 'reel'
    ? (text: string, parentId?: string) => reelComments.addComment(text)
    : postComments.addComment;
  const isAddingComment = type === 'reel' ? reelComments.isAddingComment : postComments.isAddingComment;

  const [newComment, setNewComment] = useState('');
  const [replyingTo, setReplyingTo] = useState<CommentWithProfile | null>(null);
  const [emojiBarCommentId, setEmojiBarCommentId] = useState<string | null>(null);
  const isMobile = useIsMobile();

  // Comment filtering based on current user's hidden words
  const commentFilterEnabled = (profile as any)?.comment_filter_enabled === true;
  const hiddenWords: string[] = useMemo(() => {
    const words = (profile as any)?.hidden_words as string[] | null;
    return words ? words.map((w) => w.toLowerCase()).filter(Boolean) : [];
  }, [profile]);

  const isCommentHidden = useCallback(
    (text: string) => {
      if (!commentFilterEnabled || hiddenWords.length === 0) return false;
      const lower = text.toLowerCase();
      return hiddenWords.some((word) => lower.includes(word));
    },
    [commentFilterEnabled, hiddenWords]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || isAddingComment) return;
    if (type === 'reel') {
      await addComment(newComment);
    } else {
      await addComment(newComment, replyingTo?.id);
    }
    setNewComment('');
    setReplyingTo(null);
  };

  const handleReply = (comment: CommentWithProfile) => {
    setReplyingTo(comment);
    // Focus the input
    const input = document.querySelector<HTMLInputElement>('#comment-input');
    input?.focus();
  };

  const cancelReply = () => {
    setReplyingTo(null);
    setNewComment('');
  };

  // Insert emoji from quick-bar into reply or new comment (item #14)
  const insertEmoji = (emoji: string) => {
    if (replyingTo) {
      setNewComment((prev) => prev + emoji);
    } else {
      setNewComment((prev) => prev + emoji);
    }
    setEmojiBarCommentId(null);
    // Focus input
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('#comment-input');
      input?.focus();
    }, 0);
  };

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email}`;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'p-0 flex flex-col animate-slide-up',
          isMobile
            ? 'h-[80vh] rounded-t-xl'
            : 'h-full w-full sm:max-w-md border-l'
        )}
      >
        <SheetHeader className="glass-premium border-b border-border px-4 py-3">
          <SheetTitle className="text-center text-sm font-semibold">
            Comments
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {isLoading ? (
            <div className="space-y-4 px-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex gap-3">
                  <div className="w-8 h-8 rounded-full skeleton-premium shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-32 rounded skeleton-premium" />
                    <div className="h-3 w-48 rounded skeleton-premium" />
                  </div>
                </div>
              ))}
            </div>
          ) : comments.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <MessageCircle className="w-8 h-8" />
              </div>
              <p className="empty-state-title">No comments yet</p>
              <p className="empty-state-description">Start the conversation.</p>
            </div>
          ) : (
            comments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onReply={handleReply}
                onToggleLike={(commentId, isLiked) => {
                  if (type === 'post') {
                    postComments.toggleCommentLike(commentId, isLiked);
                  }
                }}
                canLike={type === 'post'}
                isCommentHidden={isCommentHidden}
                onShowEmojiBar={(commentId) => setEmojiBarCommentId(commentId)}
              />
            ))
          )}
        </div>

        {/* Emoji quick-bar (item #14) — appears when user clicks emoji on a comment */}
        {emojiBarCommentId && (
          <div className="border-t border-border px-4 py-2 flex gap-2 bg-secondary/30">
            {['❤️', '👍', '😂', '😮', '😢', '🙏'].map((emoji) => (
              <button
                key={emoji}
                onClick={() => insertEmoji(emoji)}
                className="text-xl hover:scale-125 transition-transform active:scale-95"
              >
                {emoji}
              </button>
            ))}
            <button
              onClick={() => setEmojiBarCommentId(null)}
              className="ml-auto text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Close
            </button>
          </div>
        )}

        {/* Reply indicator */}
        {replyingTo && (
          <div className="px-4 py-2 border-t border-border flex items-center justify-between bg-secondary/40">
            <span className="text-xs text-muted-foreground">
              Replying to <span className="font-semibold text-foreground">{replyingTo.profile?.username}</span>
            </span>
            <button onClick={cancelReply} className="text-xs text-muted-foreground hover:opacity-70 transition-opacity">
              Cancel
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="sticky bottom-0 border-t border-border px-4 py-3 flex items-center gap-3 bg-background"
        >
          <Avatar
            src={profile?.avatar_url || defaultAvatar}
            alt="You"
            size="sm"
            className="ring-1 ring-border rounded-full"
          />
          <Input
            id="comment-input"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder={replyingTo ? `Reply to ${replyingTo.profile?.username}...` : 'Add a comment...'}
            className="input-premium flex-1 border-0 px-3 transition-colors duration-200"
          />
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            disabled={!newComment.trim() || isAddingComment}
            className="text-primary font-semibold disabled:opacity-50 btn-press transition-transform duration-100"
          >
            {isAddingComment ? (
              <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-primary"></div>
            ) : (
              <Send className="w-5 h-5" />
            )}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
};

const CommentItem: React.FC<{
  comment: CommentWithProfile;
  onReply: (comment: CommentWithProfile) => void;
  onToggleLike: (commentId: string, isLiked: boolean) => void;
  canLike: boolean;
  isCommentHidden?: (text: string) => boolean;
  isReply?: boolean;
  onShowEmojiBar?: (commentId: string) => void;
}> = ({ comment, onReply, onToggleLike, canLike, isCommentHidden, isReply = false, onShowEmojiBar }) => {
  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${comment.profile?.username}`;
  const hidden = isCommentHidden ? isCommentHidden(comment.text) : false;

  return (
    <div className={cn('group flex gap-3 px-4 py-1 rounded-md transition-colors duration-150 hover:bg-secondary/40', isReply && 'ml-11')}>
      <Avatar
        src={comment.profile?.avatar_url || defaultAvatar}
        alt={comment.profile?.username || 'User'}
        size={isReply ? 'xs' : 'sm'}
        className="ring-1 ring-border rounded-full"
      />
      <div className="flex-1">
        <div className="text-sm">
          <span className="font-semibold text-sm mr-1">
            {comment.profile?.username || 'user'}
          </span>
          {comment.profile?.is_verified && (
            <VerifiedBadge className="w-3 h-3 inline-block mr-1" />
          )}
          {hidden ? (
            <span className="italic text-muted-foreground">[Comment hidden]</span>
          ) : (
            <>
              <span className="text-foreground">{comment.text}</span>
              {comment.text.trim().length > 0 && (
                <TranslateButton text={comment.text} />
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
          <span className="text-[10px] uppercase tracking-wide">
            {formatDistanceToNow(new Date(comment.created_at), { addSuffix: false })}
          </span>
          {comment.likes_count > 0 && (
            <span className="tabular-nums">{comment.likes_count} {comment.likes_count === 1 ? 'like' : 'likes'}</span>
          )}
          <button onClick={() => onReply(comment)} className="font-semibold hover:opacity-70 transition-opacity">
            Reply
          </button>
          {/* Emoji quick-bar trigger (item #14) */}
          {onShowEmojiBar && (
            <button
              onClick={() => onShowEmojiBar(comment.id)}
              className="opacity-0 group-hover:opacity-100 hover:scale-110 transition-all text-sm"
              title="Quick react"
            >
              😊
            </button>
          )}
        </div>

        {/* Render replies */}
        {comment.replies && comment.replies.length > 0 && (
          <div className="mt-3 space-y-3">
            {comment.replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                onReply={onReply}
                onToggleLike={onToggleLike}
                canLike={canLike}
                isCommentHidden={isCommentHidden}
                onShowEmojiBar={onShowEmojiBar}
                isReply
              />
            ))}
          </div>
        )}
      </div>
      {canLike && (
        <button
          onClick={() => onToggleLike(comment.id, !!comment.isLiked)}
          className="self-start pt-1 hover:opacity-60 transition-opacity"
        >
          <HeartIcon
            filled={!!comment.isLiked}
            className={`w-3.5 h-3.5 ${comment.isLiked ? 'text-like' : 'text-muted-foreground'}`}
          />
        </button>
      )}
    </div>
  );
};
