import React from 'react';
import { cn } from '@/lib/utils';

interface AvatarProps {
  src: string;
  alt: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  hasStory?: boolean;
  isOwn?: boolean;
  className?: string;
  onClick?: () => void;
}

const sizeClasses = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-20 h-20',
};

const ringClasses = {
  xs: 'p-[1px]',
  sm: 'p-[2px]',
  md: 'p-[2px]',
  lg: 'p-[3px]',
  xl: 'p-[3px]',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  alt,
  size = 'md',
  hasStory = false,
  isOwn = false,
  className,
  onClick,
}) => {
  const content = (
    <img
      src={src}
      alt={alt}
      className={cn(
        'rounded-full object-cover bg-muted',
        sizeClasses[size],
        onClick && 'cursor-pointer'
      )}
      onClick={onClick}
    />
  );

  if (hasStory) {
    return (
      <div
        className={cn(
          'rounded-full',
          ringClasses[size],
          hasStory ? 'story-ring' : '',
          className
        )}
      >
        <div className="bg-background rounded-full p-[2px]">
          {content}
        </div>
      </div>
    );
  }

  if (isOwn) {
    return (
      <div className={cn('relative', className)}>
        {content}
        <button className="absolute bottom-0 right-0 w-5 h-5 bg-primary rounded-full flex items-center justify-center border-2 border-background">
          <span className="text-primary-foreground text-xs font-bold">+</span>
        </button>
      </div>
    );
  }

  return <div className={className}>{content}</div>;
};
