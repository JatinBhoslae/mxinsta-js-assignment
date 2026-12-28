import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '@/components/ui/UserAvatar';
import {
  HeartIcon,
  CommentIcon,
  ShareIcon,
  SaveIcon,
  MoreIcon,
  VerifiedBadge,
} from '@/components/icons/InstagramIcons';
import { cn } from '@/lib/utils';
import { timeAgo } from '@/lib/format';
import { useLikes, useSaves } from '@/hooks/useLikes';
import { useComments } from '@/hooks/useComments';
import { CommentsDrawer } from './CommentsDrawer';
import { CaptionText } from './CaptionText';
import { ShareModal } from './ShareModal';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { PostInsightsButton } from '@/components/post/PostInsightsButton';
import { PromotionModal } from '@/components/promotions/PromotionModal';
import { ReportDialog } from '@/components/admin/ReportDialog';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { useIsAdmin } from '@/hooks/useUserRole';
import { useUndoableDelete, useUndoableUpdate } from '@/hooks/useUndoableDelete';
import { useRepost } from '@/hooks/useReposts';
import { Repeat2, Pin, ChevronDown, FolderPlus, Check } from 'lucide-react';
import { useCollections, useAddToCollection } from '@/hooks/useCollections';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useQueryClient, useQuery } from '@tanstack/react-query';

interface PostData {
  id: string;
  user_id: string;
  caption: string | null;
  location: string | null;
  alt_text?: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  images: { id: string; image_url: string; position: number }[];
  views_count?: number;
  reach_count?: number;
  is_pinned?: boolean;
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
}

interface PostCardProps {
  post: PostData;
  compact?: boolean;
}

export const PostCard: React.FC<PostCardProps> = ({ post, compact = false }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: currentProfile } = useCurrentUserProfile();
  const { isLiked, likesCount, toggleLike } = useLikes(post.id);
  const { isSaved, toggleSave } = useSaves(post.id);
  const { commentsCount } = useComments(post.id);
  const { isReposted, repostCount, toggleRepost, isPending: repostPending } = useRepost(post.id);
  const { collections, createCollection, isCreating: isCreatingCollection } = useCollections();
  const addToCollection = useAddToCollection();

  
  const [showHeart, setShowHeart] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [showPromotionModal, setShowPromotionModal] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showCommentsConfirm, setShowCommentsConfirm] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCollectionDialog, setShowCollectionDialog] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const isAdmin = useIsAdmin();
  const undoableDelete = useUndoableDelete();
  const undoableUpdate = useUndoableUpdate();
  const queryClient = useQueryClient();

  // Save button pop animation
  const [saveAnimating, setSaveAnimating] = useState(false);
  const handleSaveClick = useCallback(() => {
    setSaveAnimating(true);
    setTimeout(() => setSaveAnimating(false), 350);
    toggleSave();
  }, [toggleSave]);

  const isOwnPost = user?.id === post.user_id;
  const isPinned = (post as { is_pinned?: boolean }).is_pinned ?? false;

  // Fetch accepted collaborators for this post
  const { data: collaborators = [] } = useQuery({
    queryKey: ['post-collaborators', post.id],
    queryFn: async () => {
      const { data, error } = await api
        .from('post_collaborators')
        .select('collaborator_id, profiles!post_collaborators_collaborator_id_fkey(username, user_id, avatar_url, is_verified)')
        .eq('post_id', post.id)
        .eq('status', 'accepted');
      if (error) throw error;
      return (data || []).map((c: any) => c.profiles).filter(Boolean) as {
        username: string;
        user_id: string;
        avatar_url: string | null;
        is_verified: boolean;
      }[];
    },
  });
  const isProfessionalAccount = currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator';
  const showInsights = isOwnPost && isProfessionalAccount;
  const commentsDisabled = (post as { comments_disabled?: boolean }).comments_disabled ?? false;

  const handleProfileClick = () => {
    navigate(`/profile/${post.profile.user_id}`);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/post/${post.id}`);
    toast({ title: 'Link copied to clipboard' });
  };

  const handleReport = () => {
    setShowReport(true);
  };

  const handleAdminDelete = () => {
    undoableDelete({
      table: 'posts',
      id: post.id,
      label: 'Post',
      invalidateKeys: [['posts'], ['feed']],
    });
  };

  const handleToggleComments = () => {
    undoableUpdate({
      table: 'posts',
      id: post.id,
      patch: { comments_disabled: !commentsDisabled },
      previous: { comments_disabled: commentsDisabled },
      successTitle: !commentsDisabled
        ? 'Comments disabled on this post'
        : 'Comments enabled on this post',
      undoTitle: 'Comment setting restored',
      invalidateKeys: [['posts'], ['feed']],
    });
  };

  const handleTogglePin = async () => {
    if (!user?.id) return;
    try {
      if (!isPinned) {
        // Check how many pinned posts already exist
        const { count, error: countError } = await api
          .from('posts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('is_pinned', true);
        if (countError) throw countError;
        if ((count ?? 0) >= 3) {
          toast({ title: 'You can only pin up to 3 posts' });
          return;
        }
      }
      const { error } = await api
        .from('posts')
        .update({ is_pinned: !isPinned })
        .eq('id', post.id);
      if (error) throw error;
      toast({ title: isPinned ? 'Unpinned from profile' : 'Pinned to profile' });
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update pin',
        variant: 'destructive',
      });
    }
  };
  const handleDoubleTap = () => {
    if (!isLiked) {
      toggleLike();
    }
    setShowHeart(true);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.(15);
    }
    setTimeout(() => setShowHeart(false), 800);
  };

  const handleLike = () => {
    toggleLike();
  };

  const formatCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const images = post.images.map(img => img.image_url);

  return (
    <>
      <article className={cn(
        'pb-4 mb-4',
        compact && 'bg-card rounded-lg shadow-sm-premium overflow-hidden pb-0 mb-0'
      )}>
        {/* Header */}
        <div className={cn('flex items-center justify-between px-1 py-3', compact && 'px-4 py-2')}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={handleProfileClick}
              className="flex items-center gap-3 hover:opacity-80 transition-opacity shrink-0"
            >
              <Avatar
                src={post.profile.avatar_url || undefined}
                alt={post.profile.username}
                size="sm"
                className="ring-1 ring-border rounded-full"
              />
              <div className="flex flex-col text-left">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-sm">{post.profile.username}</span>
                  {post.profile.is_verified && <VerifiedBadge className="w-4 h-4" />}
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {' · '}
                    {timeAgo(post.created_at)}
                  </span>
                </div>
                {post.location && (
                  <span className="text-xs text-muted-foreground">{post.location}</span>
                )}
              </div>
            </button>
            {collaborators.length > 0 && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm text-muted-foreground shrink-0">and</span>
                <button
                  onClick={() => navigate(`/profile/${collaborators[0].user_id}`)}
                  className="flex items-center gap-1.5 hover:opacity-80 transition-opacity min-w-0"
                >
                  <Avatar
                    src={collaborators[0].avatar_url || undefined}
                    alt={collaborators[0].username}
                    size="sm"
                    className="ring-1 ring-border rounded-full"
                  />
                  <span className="font-semibold text-sm truncate">@{collaborators[0].username}</span>
                  {collaborators[0].is_verified && <VerifiedBadge className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-2 hover:opacity-60 transition-opacity btn-press">
                <MoreIcon className="w-6 h-6" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={handleCopyLink} className="hover:bg-muted/50 transition-colors duration-150">
                Copy link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate(`/profile/${post.profile.user_id}`)} className="hover:bg-muted/50 transition-colors duration-150">
                Go to profile
              </DropdownMenuItem>
              {isOwnPost && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleTogglePin} className="hover:bg-muted/50 transition-colors duration-150 gap-2">
                    <Pin className="w-4 h-4" />
                    {isPinned ? 'Unpin from profile' : 'Pin to profile'}
                  </DropdownMenuItem>
                </>
              )}
              {!isOwnPost && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleReport} className="text-destructive hover:bg-muted/50 transition-colors duration-150">
                    Report
                  </DropdownMenuItem>
                </>
              )}
              {isAdmin && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setShowCommentsConfirm(true)} className="hover:bg-muted/50 transition-colors duration-150">
                    {commentsDisabled ? 'Enable comments (admin)' : 'Disable comments (admin)'}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setShowDeleteConfirm(true)}
                    className="text-destructive hover:bg-muted/50 transition-colors duration-150"
                  >
                    Delete post (admin)
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Image */}
        <div 
          className={cn(
            'relative aspect-square bg-secondary overflow-hidden',
            !compact && 'rounded-sm'
          )}
          onDoubleClick={handleDoubleTap}
        >

          {images.length > 0 ? (
            <>
              <img
                src={images[currentImageIndex]}
                alt={post.alt_text?.trim() || 'Post'}
                className="w-full h-full object-cover transition-transform duration-700"
              />
              {post.alt_text?.trim() && (
                <span
                  className="absolute top-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white pointer-events-none"
                  title={post.alt_text}
                >
                  Alt text
                </span>
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
              No image
            </div>
          )}

          {/* Double tap heart animation */}
          {showHeart && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <HeartIcon
                filled
                className="w-24 h-24 text-white drop-shadow-[0_2px_12px_rgba(237,73,86,0.6)] animate-heart-burst"
              />
            </div>
          )}

          {/* Carousel indicators */}
          {images.length > 1 && (
            <>
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1">
                {images.map((_, index) => (
                  <div
                    key={index}
                    className={cn(
                      'w-1.5 h-1.5 rounded-full transition-all',
                      index === currentImageIndex
                        ? 'bg-white w-2'
                        : 'bg-white/40'
                    )}
                  />
                ))}
              </div>
              
              {/* Navigation buttons */}
              {currentImageIndex > 0 && (
                <button
                  onClick={() => setCurrentImageIndex(currentImageIndex - 1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-background/80 flex items-center justify-center shadow-lg transition-opacity duration-200 active:scale-90"
                >
                  ‹
                </button>
              )}
              {currentImageIndex < images.length - 1 && (
                <button
                  onClick={() => setCurrentImageIndex(currentImageIndex + 1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-background/80 flex items-center justify-center shadow-lg transition-opacity duration-200 active:scale-90"
                >
                  ›
                </button>
              )}
            </>
          )}
        </div>

        {/* Actions */}
        <div className={cn('px-1 pt-3', compact && 'px-4 py-3')}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-4">
              <button
                onClick={handleLike}
                className={cn(
                  'flex items-center gap-1.5 btn-press hover:opacity-60 transition-opacity',
                  isLiked && 'animate-like'
                )}
              >
                <HeartIcon
                  filled={isLiked}
                  className={cn('w-6 h-6', isLiked && 'text-like')}
                />
                {likesCount > 0 && (
                  <span className="text-sm font-semibold tabular-nums">{formatCount(likesCount)}</span>
                )}
              </button>
              <button 
                onClick={() => setShowComments(true)}
                className="flex items-center gap-1.5 btn-press hover:opacity-60 transition-opacity"
              >
                <CommentIcon className="w-6 h-6" />
                {commentsCount > 0 && (
                  <span className="text-sm font-semibold tabular-nums">{formatCount(commentsCount)}</span>
                )}
              </button>
              <button
                onClick={() => toggleRepost()}
                disabled={repostPending}
                aria-label={isReposted ? 'Remove repost' : 'Repost'}
                className={cn(
                  'flex items-center gap-1.5 btn-press hover:opacity-60 transition-opacity',
                  isReposted && 'text-primary'
                )}
              >
                <Repeat2 className={cn('w-6 h-6', isReposted && 'text-primary')} strokeWidth={isReposted ? 2.4 : 1.8} />
                {repostCount > 0 && <span className="text-sm font-semibold tabular-nums">{formatCount(repostCount)}</span>}
              </button>
              <button
                onClick={() => setShowShareModal(true)}
                className="btn-press hover:opacity-60 transition-opacity"
              >
                <ShareIcon className="w-6 h-6" />
              </button>

            </div>
            <div className="flex items-center">
              <button
                onClick={handleSaveClick}
                className="btn-press hover:opacity-60 transition-opacity"
                aria-label={isSaved ? 'Remove from saved' : 'Save'}
              >
                <SaveIcon filled={isSaved} className={cn('w-6 h-6', saveAnimating && 'animate-save-pop')} />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="btn-press hover:opacity-60 transition-opacity ml-0.5"
                    aria-label="Save to collection"
                  >
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setShowCollectionDialog(true)}>
                    <FolderPlus className="w-4 h-4 mr-2" />
                    Save to collection
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Insights button for professional accounts */}
          {showInsights && (
            <PostInsightsButton
              postId={post.id}
              likesCount={likesCount}
              commentsCount={commentsCount}
              viewsCount={post.views_count}
              reachCount={post.reach_count}
              onPromote={(currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator') ? () => setShowPromotionModal(true) : undefined}
            />
          )}

          {/* Caption */}
          {post.caption && (
            <div className="text-sm leading-[18px] line-clamp-2 text-balance">
              <span className="font-semibold text-sm">{post.profile.username}</span>{' '}
              {post.profile.is_verified && (
                <VerifiedBadge className="w-3.5 h-3.5 inline-block align-text-bottom" />
              )}{' '}
              <CaptionText caption={post.caption} className="text-foreground" />
            </div>
          )}

          {/* Comments preview */}
          {commentsCount > 0 && (
            <button 
              onClick={() => setShowComments(true)}
              className="text-sm text-muted-foreground mt-1 hover:opacity-70 transition-opacity"
            >
              View all {commentsCount} comments
            </button>
          )}

          {/* Timestamp */}
          <p className="text-muted-foreground text-[10px] uppercase tracking-wide mt-1">
            {timeAgo(post.created_at)} ago
          </p>
        </div>

      </article>

      {/* Comments drawer */}
      <CommentsDrawer 
        postId={post.id} 
        isOpen={showComments} 
        onClose={() => setShowComments(false)} 
      />

      {/* Promotion modal for business and creator accounts */}
      {(currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator') && (
        <PromotionModal
          isOpen={showPromotionModal}
          onClose={() => setShowPromotionModal(false)}
          postId={post.id}
          postImage={post.images?.[0]?.image_url}
        />
      )}

      <ReportDialog
        open={showReport}
        onOpenChange={setShowReport}
        targetType="post"
        targetId={post.id}
      />

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete this post?"
        description="This will permanently remove the post for everyone. You'll have a few seconds to undo from the toast."
        confirmLabel="Delete post"
        destructive
        onConfirm={handleAdminDelete}
      />

      <ConfirmDialog
        open={showCommentsConfirm}
        onOpenChange={setShowCommentsConfirm}
        title={commentsDisabled ? 'Enable comments on this post?' : 'Disable comments on this post?'}
        description={
          commentsDisabled
            ? 'People will be able to comment again. You can undo right after.'
            : 'No one will be able to comment until you re-enable. You can undo right after.'
        }
        confirmLabel={commentsDisabled ? 'Enable comments' : 'Disable comments'}
        onConfirm={handleToggleComments}
      />

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        postId={post.id}
        postImage={post.images?.[0]?.image_url}
        postCaption={post.caption || undefined}
      />

      {/* Save to collection dialog */}
      <Dialog open={showCollectionDialog} onOpenChange={setShowCollectionDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save to collection</DialogTitle>
            <DialogDescription>
              Pick an existing collection or create a new one.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[50vh] overflow-y-auto">
            {collections.length > 0 ? (
              collections.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={async () => {
                    try {
                      await addToCollection.mutateAsync({ collectionId: col.id, postId: post.id });
                      toast({ title: 'Saved', description: `Added to "${col.name}".` });
                      setShowCollectionDialog(false);
                    } catch (error: any) {
                      toast({ title: 'Error', description: error.message || 'Failed to save to collection', variant: 'destructive' });
                    }
                  }}
                  className="flex items-center gap-3 w-full p-2 rounded-lg hover:bg-muted/60 transition-colors duration-150 text-left"
                >
                  <div className="w-10 h-10 rounded bg-muted flex items-center justify-center overflow-hidden shrink-0">
                    {col.cover_image ? (
                      <img src={col.cover_image} alt={col.name} className="w-full h-full object-cover" />
                    ) : (
                      <FolderPlus className="w-5 h-5 text-muted-foreground" />
                    )}
                  </div>
                  <span className="flex-1 text-sm font-medium truncate">{col.name}</span>
                  <Check className="w-4 h-4 text-muted-foreground opacity-0" />
                </button>
              ))
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                You don't have any collections yet.
              </p>
            )}

            <div className="pt-3 border-t border-border space-y-2">
              <Label>Create new collection</Label>
              <div className="flex gap-2">
                <Input
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Collection name"
                  className="flex-1"
                />
                <Button
                  disabled={isCreatingCollection || !newCollectionName.trim()}
                  onClick={async () => {
                    const name = newCollectionName.trim();
                    if (!name) return;
                    try {
                      await createCollection(name);
                      setNewCollectionName('');
                      toast({ title: 'Collection created', description: `"${name}" is ready.` });
                    } catch (error: any) {
                      toast({ title: 'Error', description: error.message || 'Failed to create collection', variant: 'destructive' });
                    }
                  }}
                >
                  Create
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
