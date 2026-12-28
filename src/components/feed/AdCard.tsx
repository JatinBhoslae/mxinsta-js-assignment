import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { PostCard } from './PostCard';
import { useAdImpression, trackAdClick } from '@/hooks/useAdTracking';
import { ReportDialog } from '@/components/admin/ReportDialog';
import { MoreIcon } from '@/components/icons/InstagramIcons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

interface AdPost {
  id: string;
  user_id: string;
  caption: string | null;
  location: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  images: { id: string; image_url: string; position: number }[];
  views_count?: number;
  reach_count?: number;
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
}

interface AdCardProps {
  promotionId: string;
  post: AdPost;
  promotionName?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

/**
 * Renders a sponsored post in the feed with an "Ad" / "Sponsored" header.
 * Wraps PostCard for the full post experience, but adds:
 *  - A "Sponsored" label in the header
 *  - Impression tracking via IntersectionObserver
 *  - Click tracking on the post
 *  - An optional CTA button overlay
 */
export const AdCard: React.FC<AdCardProps> = ({
  promotionId,
  post,
  promotionName,
  ctaLabel,
  ctaUrl,
}) => {
  const navigate = useNavigate();
  const impressionRef = useAdImpression(promotionId);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [showAboutDialog, setShowAboutDialog] = useState(false);

  const handleAdClick = () => {
    trackAdClick(promotionId);
    if (ctaUrl) {
      window.open(ctaUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleProfileClick = () => {
    trackAdClick(promotionId);
    navigate(`/profile/${post.profile.user_id}`);
  };

  return (
    <article
      ref={impressionRef as React.RefObject<HTMLElement>}
      className="pb-4 mb-4 animate-fade-in"
    >
      {/* Header — Instagram-style: username + "Sponsored" label */}
      <div className="flex items-center justify-between px-1 py-3">
        <button
          onClick={handleProfileClick}
          className="flex items-center gap-3 hover:opacity-80 transition-opacity"
        >
          <Avatar
            src={post.profile.avatar_url || undefined}
            alt={post.profile.username}
            size="sm"
            hasStory={true}
          />
          <div className="flex flex-col text-left">
            <div className="flex items-center gap-1">
              <span className="font-semibold text-sm">{post.profile.username}</span>
              {post.profile.is_verified && <VerifiedBadge className="w-4 h-4" />}
            </div>
            <span className="text-xs text-muted-foreground">Sponsored</span>
          </div>
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="p-1">
              <MoreIcon className="w-5 h-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem
              onClick={() => {
                // Item #10: hide this ad for the session via localStorage
                const hiddenAds = JSON.parse(localStorage.getItem('mx_hidden_ads') || '[]');
                if (!hiddenAds.includes(promotionId)) {
                  hiddenAds.push(promotionId);
                  localStorage.setItem('mx_hidden_ads', JSON.stringify(hiddenAds));
                }
                window.location.reload(); // Re-render feed without this ad
              }}
            >
              Hide ad
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowReportDialog(true)}>
              Report ad
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowAboutDialog(true)}>
              About this ad
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Report ad dialog */}
      <ReportDialog
        open={showReportDialog}
        onOpenChange={setShowReportDialog}
        targetType="post"
        targetId={post.id}
      />

      {/* About this ad dialog */}
      <Dialog open={showAboutDialog} onOpenChange={setShowAboutDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>About this ad</DialogTitle>
            <DialogDescription>
              {promotionName
                ? `This post was promoted as "${promotionName}" by ${post.profile.display_name || post.profile.username}.`
                : `This post was promoted by ${post.profile.display_name || post.profile.username}.`}{' '}
              Advertisers choose their audience based on criteria like location, age, and interests.
              Ads are labeled so you know when content is paid.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      {/* Post image — clickable for ad tracking */}
      <div onClick={handleAdClick} className="cursor-pointer">
        <PostCard post={post} compact={false} />
      </div>

      {/* Optional CTA button */}
      {ctaLabel && (
        <div className="px-1 mt-2">
          <button
            onClick={handleAdClick}
            className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold active:scale-[0.98] transition-transform"
          >
            {ctaLabel}
          </button>
        </div>
      )}
    </article>
  );
};
