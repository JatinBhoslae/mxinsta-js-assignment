import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

interface SharedPostPreviewProps {
  postId?: string | null;
  reelId?: string | null;
  fallbackText?: string;
  /** Tailwind text classes to inherit bubble contrast. */
  className?: string;
}

/**
 * Compact preview card for posts/reels shared into a DM.
 * Fetches thumbnail + caption snippet and navigates to the post/reel on tap.
 * Falls back to plain text when metadata or the target is missing.
 */
export const SharedPostPreview: React.FC<SharedPostPreviewProps> = ({
  postId,
  reelId,
  fallbackText,
  className,
}) => {
  const navigate = useNavigate();
  const targetId = postId || reelId || null;
  const isReel = !postId && !!reelId;

  const { data } = useQuery({
    queryKey: ['dm-shared-preview', targetId, isReel],
    queryFn: async () => {
      if (!targetId) return null;
      if (isReel) {
        const { data: reel } = await api
          .from('reels')
          .select('caption, thumbnail_url, video_url')
          .eq('id', targetId)
          .maybeSingle();
        if (!reel) return null;
        return {
          caption: reel.caption as string | null,
          imageUrl: (reel.thumbnail_url || reel.video_url) as string | null,
        };
      }
      const { data: post } = await api
        .from('posts')
        .select('caption')
        .eq('id', targetId)
        .maybeSingle();
      const { data: images } = await api
        .from('post_images')
        .select('image_url')
        .eq('post_id', targetId)
        .order('position', { ascending: true })
        .limit(1);
      if (!post) return null;
      return {
        caption: post.caption as string | null,
        imageUrl: (images?.[0]?.image_url as string | null) ?? null,
      };
    },
    enabled: !!targetId,
  });

  // Missing metadata or failed lookup → honest fallback text.
  if (!targetId || !data) {
    return (
      <div className={className}>
        <p className="text-sm font-medium">Shared a {isReel ? 'reel' : 'post'}</p>
        {fallbackText && <p className="text-sm opacity-80">{fallbackText}</p>}
      </div>
    );
  }

  const captionSnippet = (data.caption || '').slice(0, 80);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigate(isReel ? '/reels' : `/post/${targetId}`);
      }}
      className={`w-56 max-w-full text-left rounded-xl overflow-hidden border border-current/20 bg-background/10 backdrop-blur-sm transition-transform active:scale-[0.98] ${className || ''}`}
    >
      {data.imageUrl ? (
        <img
          src={data.imageUrl}
          alt={data.caption || 'Shared post'}
          className="w-full h-28 object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-20 flex items-center justify-center text-xs opacity-70">
          {isReel ? 'Reel' : 'Post'}
        </div>
      )}
      <div className="p-2">
        {captionSnippet ? (
          <p className="text-xs leading-snug line-clamp-2">{captionSnippet}</p>
        ) : (
          <p className="text-xs opacity-70">View {isReel ? 'reel' : 'post'}</p>
        )}
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70 mt-1 inline-block">
          View {isReel ? 'reel' : 'post'} →
        </span>
      </div>
    </button>
  );
};