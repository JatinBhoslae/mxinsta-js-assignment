import React, { useState, useRef, useEffect, useCallback } from 'react';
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
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useFollowStatus, useToggleFollow } from '@/hooks/useFollows';
import { BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import { useReelLikes, useReelSaves, useReelComments, useRemixParent, type ReelWithProfile } from '@/hooks/useReels';
import { useAudioTrack } from '@/hooks/useAudioLibrary';
import { CommentsDrawer } from '@/components/feed/CommentsDrawer';
import { PromotionModal } from '@/components/promotions/PromotionModal';
import { CaptionText } from '@/components/feed/CaptionText';

interface ReelCardProps {
  reel: ReelWithProfile;
  isActive: boolean;
}

export const ReelCard: React.FC<ReelCardProps> = ({ reel, isActive }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: currentProfile } = useCurrentUserProfile();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [showHeart, setShowHeart] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [showPromotionModal, setShowPromotionModal] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [videoError, setVideoError] = useState(false);

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${reel.profile.username}`;

  const { isLiked, likesCount, toggleLike, isPending: likePending } = useReelLikes(reel.id);
  const { isSaved, toggleSave } = useReelSaves(reel.id);
  const { commentsCount } = useReelComments(reel.id);
  const { data: isFollowing } = useFollowStatus(reel.user_id);
  const toggleFollowMutation = useToggleFollow();

  // Caption expansion (item #13)
  const [captionExpanded, setCaptionExpanded] = useState(false);

  // Audio track (fetch from audio_tracks table if audio_track_id is set)
  const { data: audioTrack } = useAudioTrack(reel.audio_track_id ?? null);
  // Remix parent creator profile
  const { data: remixParentProfile } = useRemixParent(reel.remix_parent_id ?? null);

  const isOwnReel = user?.id === reel.user_id;
  const isProfessionalAccount = currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator';
  const canViewInsights = isOwnReel && isProfessionalAccount;

  // Determine the audio display label and cover image
  const audioLabel = audioTrack
    ? `${audioTrack.title} - ${audioTrack.artist}`
    : reel.audio_name
      ? `${reel.audio_name} - ${reel.audio_artist || reel.profile.username}`
      : `Original audio - ${reel.profile.username}`;
  const audioCover = audioTrack?.cover_image || reel.profile.avatar_url || defaultAvatar;
  const showRemixButton = reel.is_remixable !== false;
  const isRemix = !!reel.remix_parent_id;

  // Autoplay/pause based on visibility
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (isActive && !videoError) {
      video.play().catch(() => {
        // Autoplay might be blocked, try muted
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
    } else {
      video.pause();
    }
  }, [isActive, videoError]);

  // Toggle mute
  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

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

  const handleCopyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/reels?reel=${reel.id}`);
    // Increment the reel's share counter
    api
      .from('reels')
      .update({ shares_count: (reel.shares_count ?? 0) + 1 })
      .eq('id', reel.id)
      .then(() => {});
    toast({ title: 'Link copied to clipboard' });
  };

  const formatCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(0)}K`;
    return count.toString();
  };

  return (
    <div
      className="relative flex h-full w-full items-center justify-center bg-black"
      onDoubleClick={handleDoubleTap}
    >
      {/* IG web layout: 9:16 video centered, action rail beside it on the right. */}
      <div className="flex h-full w-full items-center justify-center md:gap-2 md:px-4 md:py-4">
        {/* ---------------- Stage ---------------- */}
        <div className="relative h-full w-full shrink-0 overflow-hidden bg-black md:h-full md:w-auto md:aspect-[9/16] md:max-w-[calc(100%-4rem)]">
          {!videoError ? (
            <video
              ref={videoRef}
              src={reel.video_url}
              poster={reel.thumbnail_url || undefined}
              className="absolute inset-0 h-full w-full object-cover"
              loop
              muted={isMuted}
              playsInline
              preload="metadata"
              onClick={toggleMute}
              onError={() => setVideoError(true)}
            />
          ) : (
            <img
              src={reel.thumbnail_url || defaultAvatar}
              alt="Reel"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}

          {/* Readability gradients */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/40 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

          {/* Remix attribution */}
          {isRemix && remixParentProfile && (
            <button
              onClick={() => navigate(`/profile/${remixParentProfile.user_id}`)}
              className="absolute left-3 top-3 z-20 flex max-w-[70%] items-center gap-1.5 rounded-full bg-black/40 px-3 py-1.5 backdrop-blur-sm transition-transform duration-150 active:scale-95"
              title={`Remixed from @${remixParentProfile.username}`}
            >
              <svg className="h-4 w-4 shrink-0 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7V4h4" />
                <path d="M20 7V4h-4" />
                <path d="M4 17v3h4" />
                <path d="M20 17v3h-4" />
                <rect x="8" y="8" width="8" height="8" rx="1" />
              </svg>
              <span className="truncate text-xs font-medium text-white drop-shadow-lg">
                Remixed from @{remixParentProfile.username}
              </span>
            </button>
          )}

          {/* Double-tap heart */}
          {showHeart && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <HeartIcon filled className="h-28 w-28 animate-heart-burst text-white drop-shadow-2xl" />
            </div>
          )}

          {/* Caption block — anchored bottom-left inside the video, like IG */}
          <div className="absolute inset-x-3 bottom-3 z-10 pr-10 md:pr-12">
            <div className="mb-2 flex items-center gap-2">
              <button
                onClick={() => navigate(`/profile/${reel.user_id}`)}
                className="shrink-0"
                aria-label={`Open @${reel.profile.username}`}
              >
                <Avatar
                  src={reel.profile.avatar_url || undefined}
                  alt={reel.profile.username}
                  size="sm"
                  className="ring-1 ring-white/60"
                />
              </button>
              <button
                onClick={() => navigate(`/profile/${reel.user_id}`)}
                className="truncate text-sm font-semibold text-white drop-shadow-lg hover:underline"
              >
                {reel.profile.username}
              </button>
              {reel.profile.is_verified && <VerifiedBadge className="shrink-0 text-white" />}
              {!isOwnReel && (
                <button
                  onClick={() => toggleFollowMutation.mutate({ targetUserId: reel.user_id, isFollowing: !!isFollowing })}
                  className={cn(
                    'shrink-0 rounded-lg border px-2.5 py-0.5 text-xs font-semibold transition-colors duration-100 active:scale-[0.97]',
                    isFollowing
                      ? 'border-white/40 text-white/70 hover:border-white/70'
                      : 'border-white text-white hover:bg-white/15'
                  )}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
              )}
            </div>

            {reel.caption && (
              <div className="mb-2">
                <div className={cn('text-sm leading-snug text-white drop-shadow-lg', captionExpanded ? '' : 'line-clamp-2')}>
                  <CaptionText caption={reel.caption} className="text-white" />
                </div>
                {reel.caption.length > 50 && (
                  <button
                    onClick={() => setCaptionExpanded(!captionExpanded)}
                    className="text-xs text-white/80 hover:text-white transition-colors mt-0.5"
                  >
                    {captionExpanded ? 'less' : '... more'}
                  </button>
                )}
              </div>
            )}

            <button
              onClick={() => {
                if (reel.audio_track_id) {
                  navigate(`/audio/${reel.audio_track_id}`);
                } else {
                  toast({ title: 'Original audio', description: `Original audio by @${reel.profile.username}` });
                }
              }}
              title={audioLabel}
              className="flex max-w-full items-center gap-1.5 text-left"
            >
              <svg className="h-3 w-3 shrink-0 text-white" viewBox="0 0 24 24" fill="currentColor">
                <path d="M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9V5l11-2v9.5a2.5 2.5 0 1 1-2.5-2.5H20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="6.5" cy="17.5" r="2.2" />
                <circle cx="17.5" cy="12.5" r="2.2" />
              </svg>
              <span className="truncate text-xs font-medium text-white/95 drop-shadow-lg">
                {audioLabel}
              </span>
            </button>
          </div>

          {/* Mute toggle — bottom-right inside the video, like IG */}
          {isActive && (
            <button
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="absolute bottom-4 right-3 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm transition-colors hover:bg-black/70"
            >
              {isMuted ? (
                <svg className="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg className="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>
          )}
        </div>

        {/* ---------------- Action rail ---------------- */}
        {/* Overlays the video edge on phones; sits in its own column on desktop. */}
        <div className="absolute bottom-4 right-1 z-20 flex flex-col items-center gap-3 md:static md:inset-auto md:z-auto md:mb-4 md:shrink-0 md:self-end md:gap-3.5">
          <RailButton
            label={formatCount(likesCount)}
            onClick={() => !likePending && toggleLike()}
            disabled={likePending}
          >
            <HeartIcon
              filled={isLiked}
              className={cn('h-6 w-6 drop-shadow-lg', isLiked ? 'animate-like text-like' : 'text-white')}
            />
          </RailButton>

          <RailButton label={formatCount(commentsCount)} onClick={() => setShowComments(true)}>
            <CommentIcon className="h-6 w-6 text-white drop-shadow-lg" />
          </RailButton>

          <RailButton label={formatCount(reel.shares_count)} onClick={handleCopyLink}>
            <ShareIcon className="h-6 w-6 text-white drop-shadow-lg" />
          </RailButton>

          {showRemixButton && (
            <RailButton label="Remix" title="Remix this reel" onClick={() => navigate(`/create?remix=${reel.id}`)}>
              <svg className="h-6 w-6 text-white drop-shadow-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7V4h4" />
                <path d="M20 7V4h-4" />
                <path d="M4 17v3h4" />
                <path d="M20 17v3h-4" />
                <rect x="8" y="8" width="8" height="8" rx="1" />
              </svg>
            </RailButton>
          )}

          <RailButton label="" onClick={() => toggleSave()}>
            <SaveIcon filled={isSaved} className="h-6 w-6 text-white drop-shadow-lg" />
          </RailButton>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex h-8 w-8 items-center justify-center transition-transform duration-100 active:scale-90"
                aria-label="More options"
              >
                <MoreIcon className="h-5 w-5 text-white drop-shadow-lg" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem className="transition-colors duration-150 hover:bg-muted/50" onClick={handleCopyLink}>
                Copy link
              </DropdownMenuItem>
              <DropdownMenuItem className="transition-colors duration-150 hover:bg-muted/50" onClick={() => navigate(`/profile/${reel.user_id}`)}>
                Go to profile
              </DropdownMenuItem>
              {!isOwnReel && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive transition-colors duration-150 hover:bg-muted/50">
                    Report
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {canViewInsights && (
            <Sheet open={showInsights} onOpenChange={setShowInsights}>
              <SheetTrigger asChild>
                <RailButton label="Insights">
                  <BarChart3 className="h-6 w-6 text-white drop-shadow-lg" />
                </RailButton>
              </SheetTrigger>
              <SheetContent side="bottom" className="h-[50vh] rounded-t-2xl">
                <SheetHeader className="pb-4">
                  <SheetTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-primary" />
                    Reel Insights
                  </SheetTitle>
                </SheetHeader>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-xl bg-muted/50 p-4 text-center">
                    <p className="text-2xl font-bold">{formatCount(reel.views_count || 0)}</p>
                    <p className="text-sm text-muted-foreground">Views</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-4 text-center">
                    <p className="text-2xl font-bold">{formatCount(likesCount)}</p>
                    <p className="text-sm text-muted-foreground">Likes</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-4 text-center">
                    <p className="text-2xl font-bold">{formatCount(commentsCount)}</p>
                    <p className="text-sm text-muted-foreground">Comments</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-4 text-center">
                    <p className="text-2xl font-bold">{formatCount(reel.shares_count)}</p>
                    <p className="text-sm text-muted-foreground">Shares</p>
                  </div>
                </div>

                {(currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator') && (
                  <Button
                    onClick={() => {
                      setShowInsights(false);
                      setShowPromotionModal(true);
                    }}
                    className="mt-4 w-full"
                    size="lg"
                  >
                    Boost this reel
                  </Button>
                )}
              </SheetContent>
            </Sheet>
          )}

          {/* Rotating album art anchors the bottom of the rail, like IG */}
          <button
            onClick={() => reel.audio_track_id && navigate(`/audio/${reel.audio_track_id}`)}
            aria-label="Open audio"
            className="h-7 w-7 shrink-0 overflow-hidden rounded-sm border border-white/40 shadow-lg"
          >
            <img
              src={audioCover}
              alt=""
              className="h-full w-full animate-spin object-cover [animation-duration:6s] motion-reduce:animate-none"
            />
          </button>
        </div>
      </div>

      <CommentsDrawer
        postId={reel.id}
        isOpen={showComments}
        onClose={() => setShowComments(false)}
        type="reel"
      />

      {(currentProfile?.account_type === 'business' || currentProfile?.account_type === 'creator') && (
        <PromotionModal
          isOpen={showPromotionModal}
          onClose={() => setShowPromotionModal(false)}
          reelId={reel.id}
          postImage={reel.thumbnail_url || reel.video_url}
        />
      )}
    </div>
  );
};

/* ---------- Rail button: icon above its count ---------- */
const RailButton: React.FC<{
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  children: React.ReactNode;
}> = ({ label, onClick, disabled, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className="flex flex-col items-center gap-0.5 transition-transform duration-100 active:scale-90 disabled:opacity-60"
  >
    <span className="flex h-8 w-8 items-center justify-center">{children}</span>
    {label ? (
      <span className="text-[11px] font-semibold leading-none text-white drop-shadow-lg">{label}</span>
    ) : null}
  </button>
);
