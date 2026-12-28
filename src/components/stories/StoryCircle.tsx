import React from 'react';
import { Avatar } from '@/components/ui/UserAvatar';
import { Story } from '@/types/instagram';
import { cn } from '@/lib/utils';
import { PlusIcon } from '@/components/icons/InstagramIcons';

interface StoryCircleProps {
  story: Story;
  isOwn?: boolean;
  onClick?: () => void;
}

export const StoryCircle: React.FC<StoryCircleProps> = ({ story, isOwn = false, onClick }) => {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center gap-1 min-w-[72px] group"
    >
      <div className="relative">
        {isOwn ? (
          <div className="relative">
            <Avatar 
              src={story.user.avatar} 
              alt={story.user.username} 
              size="lg" 
            />
            <div className="absolute bottom-0 right-0 w-6 h-6 bg-primary rounded-full flex items-center justify-center border-2 border-background shadow-lg">
              <PlusIcon className="w-4 h-4 text-primary-foreground" />
            </div>
          </div>
        ) : (
          <div className={cn(
            'rounded-full p-[2px]',
            story.hasUnviewed ? 'story-ring' : 'story-ring-seen'
          )}>
            <div className="bg-background rounded-full p-[2px]">
              <img
                src={story.user.avatar}
                alt={story.user.username}
                className="w-16 h-16 rounded-full object-cover"
              />
            </div>
          </div>
        )}
      </div>
      <span className={cn(
        'text-xs truncate w-full text-center',
        story.hasUnviewed ? 'text-foreground' : 'text-muted-foreground'
      )}>
        {isOwn ? 'Your story' : story.user.username}
      </span>
    </button>
  );
};
