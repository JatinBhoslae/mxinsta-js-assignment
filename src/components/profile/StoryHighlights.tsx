import React, { useState } from 'react';
import { PlusIcon } from '@/components/icons/InstagramIcons';
import { useHighlights, Highlight } from '@/hooks/useHighlights';
import { HighlightEditor } from './HighlightEditor';
import { HighlightViewer } from './HighlightViewer';
import { Skeleton } from '@/components/ui/skeleton';

interface StoryHighlightsProps {
  isOwn?: boolean;
  userId?: string;
}

export const StoryHighlights: React.FC<StoryHighlightsProps> = ({ isOwn = false, userId }) => {
  const { highlights, isLoading } = useHighlights(userId);
  const [showEditor, setShowEditor] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create');
  const [selectedHighlight, setSelectedHighlight] = useState<Highlight | null>(null);
  const [showViewer, setShowViewer] = useState(false);

  const handleNewClick = () => {
    setSelectedHighlight(null);
    setEditorMode('create');
    setShowEditor(true);
  };

  const handleHighlightClick = (highlight: Highlight) => {
    if (highlight.stories.length > 0) {
      setSelectedHighlight(highlight);
      setShowViewer(true);
    }
  };

  const handleHighlightLongPress = (highlight: Highlight) => {
    if (isOwn) {
      setSelectedHighlight(highlight);
      setEditorMode('edit');
      setShowEditor(true);
    }
  };

  if (isLoading) {
    return (
      <div className="px-4 py-4 border-b border-border">
        <div className="flex gap-4 overflow-x-auto hide-scrollbar">
          {isOwn && <Skeleton className="w-16 h-16 rounded-full flex-shrink-0" />}
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="w-16 h-16 rounded-full flex-shrink-0" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="px-4 py-4 border-b border-border">
        <div className="flex gap-4 overflow-x-auto hide-scrollbar">
          {isOwn && (
            <button
              onClick={handleNewClick}
              className="flex flex-col items-center gap-1 min-w-[64px] active:scale-95 transition-transform duration-150"
            >
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-border flex items-center justify-center">
                <PlusIcon className="w-8 h-8 text-muted-foreground" />
              </div>
              <span className="text-xs text-foreground">New</span>
            </button>
          )}

          {highlights.map((highlight) => {
            const coverUrl = highlight.cover_url || highlight.stories[0]?.story?.media_url;

            return (
              <button
                key={highlight.id}
                onClick={() => handleHighlightClick(highlight)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  handleHighlightLongPress(highlight);
                }}
                className="flex flex-col items-center gap-1 min-w-[64px] group active:scale-95 transition-transform duration-150"
              >
                <div className={`w-16 h-16 rounded-full overflow-hidden p-0.5 group-hover:border-primary/50 transition-colors ${coverUrl ? 'border border-border' : 'border-2 border-border'}`}>
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={highlight.name}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-muted flex items-center justify-center">
                      <span className="text-muted-foreground text-xs">Empty</span>
                    </div>
                  )}
                </div>
                <span className="text-xs text-foreground truncate w-16 text-center">{highlight.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <HighlightEditor
        open={showEditor}
        onOpenChange={setShowEditor}
        highlight={selectedHighlight}
        mode={editorMode}
      />

      <HighlightViewer
        open={showViewer}
        onOpenChange={setShowViewer}
        highlight={selectedHighlight}
      />
    </>
  );
};
