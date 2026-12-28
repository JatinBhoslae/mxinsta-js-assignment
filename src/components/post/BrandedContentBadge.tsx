import React from 'react';
import { Handshake } from 'lucide-react';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { useBrandedContent } from '@/hooks/useFeatures';

interface BrandedContentBadgeProps {
  postId: string;
}

const BrandedContentBadge: React.FC<BrandedContentBadgeProps> = ({ postId }) => {
  const { data: tags } = useBrandedContent({ post_id: postId });
  const tag = tags?.[0];

  if (!tag) return null;

  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
      <Handshake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="font-semibold">Paid partnership</span>
      <span>with</span>
      <span className="font-semibold truncate">{tag.brand_display_name}</span>
      {tag.brand_is_verified && <VerifiedBadge className="w-3 h-3 shrink-0" />}
    </div>
  );
};

export default BrandedContentBadge;
