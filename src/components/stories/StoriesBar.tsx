import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StoryCircle } from './StoryCircle';
import { StoryViewer } from './StoryViewer';
import { StoryUpload } from './StoryUpload';
import { useStories, GroupedStories } from '@/hooks/useStories';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useActiveLives } from '@/hooks/useLive';

export const StoriesBar: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: profile } = useCurrentUserProfile();
  const { groupedStories, isLoading, markAsViewed } = useStories();
  const { data: activeLives = [] } = useActiveLives();
  const liveByUserId = new Map(activeLives.map((l) => [l.creator_id, l.id]));
  const [viewerOpen, setViewerOpen] = useState(false);
  const [initialUserIndex, setInitialUserIndex] = useState(0);
  const [showUpload, setShowUpload] = useState(false);

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email}`;

  // Check if current user has stories
  const userHasStories = groupedStories.some(g => g.isOwn);

  // Create "Your story" placeholder if user doesn't have stories
  const displayStories: (GroupedStories | 'add')[] = userHasStories 
    ? groupedStories 
    : ['add', ...groupedStories];

  const handleStoryClick = (index: number, isOwn: boolean) => {
    if (displayStories[index] === 'add' || (isOwn && !userHasStories)) {
      setShowUpload(true);
    } else {
      // Adjust index if we added the 'add' placeholder
      const actualIndex = userHasStories ? index : index - 1;
      setInitialUserIndex(Math.max(0, actualIndex));
      setViewerOpen(true);
    }
  };

  return (
    <>
      <div className="bg-background md:border-0 border-b border-border">
        <div
          className="flex gap-4 px-1 py-4 overflow-x-auto no-scrollbar"
          style={{
            maskImage: 'linear-gradient(to right, transparent 0, black 12px, black calc(100% - 12px), transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to right, transparent 0, black 12px, black calc(100% - 12px), transparent 100%)',
          }}
        >

          {isLoading ? (
            // Loading skeletons
            Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center gap-1 min-w-[72px]">
                <div className="w-16 h-16 rounded-full skeleton-premium" />
                <div className="w-12 h-3 rounded skeleton-premium" />
              </div>
            ))
          ) : (
            displayStories.map((story, index) => {
              if (story === 'add') {
                // "Your story" add button
                return (
                  <button
                    key="add"
                    onClick={() => setShowUpload(true)}
                    className="flex flex-col items-center gap-1 min-w-[72px] active:scale-95 hover:scale-105 transition-transform duration-150"
                  >
                    <div className="relative">
                      <img
                        src={profile?.avatar_url || defaultAvatar}
                        alt="Your story"
                        className="w-16 h-16 rounded-full object-cover ring-1 ring-border"
                      />
                      <div className="absolute bottom-0 right-0 w-6 h-6 bg-primary rounded-full flex items-center justify-center border-2 border-background active:scale-90 transition-transform duration-100">
                        <span className="text-white text-lg font-bold leading-none">+</span>
                      </div>
                    </div>
                    <span className="text-xs text-center truncate w-16 text-foreground">Your story</span>
                  </button>
                );
              }

              const liveId = liveByUserId.get(story.userId);
              return (
                <button
                  key={story.userId}
                  onClick={() => {
                    if (liveId) {
                      navigate(`/live/${liveId}`);
                      return;
                    }
                    handleStoryClick(index, story.isOwn);
                  }}
                  className="flex flex-col items-center gap-1 min-w-[72px] active:scale-95 hover:scale-105 transition-transform duration-150"
                >
                  <div className={`relative rounded-full p-[2px] ${
                    liveId
                      ? 'story-ring'
                      : story.isOwn
                        ? ''
                        : story.hasUnviewed
                          ? 'story-ring'
                          : 'story-ring-seen'
                  }`}>
                    <div className="bg-background rounded-full p-[2px] ring-2 ring-background">
                      <img
                        src={story.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${story.username}`}
                        alt={story.username}
                        className="w-14 h-14 rounded-full object-cover"
                      />
                    </div>
                    {liveId && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-red-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide border border-background">
                        Live
                      </span>
                    )}
                  </div>
                  <span className={`text-xs text-center truncate w-16 ${
                    story.hasUnviewed || story.isOwn || liveId ? 'text-foreground' : 'text-muted-foreground'
                  }`}>
                    {story.isOwn ? 'Your story' : story.username}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Story Viewer */}
      {viewerOpen && groupedStories.length > 0 && (
        <StoryViewer
          stories={groupedStories}
          initialUserIndex={initialUserIndex}
          onClose={() => setViewerOpen(false)}
          onMarkViewed={markAsViewed}
        />
      )}

      {/* Story Upload */}
      <StoryUpload 
        isOpen={showUpload} 
        onClose={() => setShowUpload(false)} 
      />
    </>
  );
};
