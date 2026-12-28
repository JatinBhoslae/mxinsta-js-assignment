import React from 'react';
import { useNavigate } from 'react-router-dom';
import { parseCaption } from '@/hooks/useHashtags';
import { cn } from '@/lib/utils';

interface CaptionTextProps {
  caption: string;
  className?: string;
  username?: string;
}

export const CaptionText: React.FC<CaptionTextProps> = ({ caption, className, username }) => {
  const navigate = useNavigate();
  const segments = parseCaption(caption);

  return (
    <span className={cn('text-sm text-balance', className)}>
      {username && (
        <span
          className="font-semibold text-sm cursor-pointer hover:opacity-70 transition-opacity"
          onClick={(e) => {
            e.stopPropagation();
            // Navigate to profile — the username is part of the caption context
          }}
        >
          {username}{' '}
        </span>
      )}
      {segments.map((seg, i) => {
        if (seg.type === 'hashtag') {
          return (
            <span
              key={i}
              className="text-primary hover:opacity-70 cursor-pointer transition-opacity"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/explore/tags/${seg.content}`);
              }}
            >
              #{seg.content}
            </span>
          );
        }
        if (seg.type === 'mention') {
          return (
            <span
              key={i}
              className="text-primary hover:opacity-70 cursor-pointer transition-opacity"
              onClick={(e) => {
                e.stopPropagation();
                // Could navigate to user profile — needs username lookup
                // For now, just style it
              }}
            >
              @{seg.content}
            </span>
          );
        }
        return <span key={i}>{seg.content}</span>;
      })}
    </span>
  );
};
