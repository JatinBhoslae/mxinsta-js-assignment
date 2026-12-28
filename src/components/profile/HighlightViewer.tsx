import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { Highlight } from '@/hooks/useHighlights';

interface HighlightViewerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  highlight: Highlight | null;
}

export const HighlightViewer: React.FC<HighlightViewerProps> = ({
  open,
  onOpenChange,
  highlight,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);

  const stories = highlight?.stories || [];
  const currentStory = stories[currentIndex]?.story;
  const duration = currentStory?.duration || 5;

  useEffect(() => {
    if (!open || !currentStory) return;

    setProgress(0);
    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          // Move to next story
          if (currentIndex < stories.length - 1) {
            setCurrentIndex(i => i + 1);
            return 0;
          } else {
            onOpenChange(false);
            return 100;
          }
        }
        return prev + (100 / (duration * 10));
      });
    }, 100);

    return () => clearInterval(interval);
  }, [open, currentIndex, currentStory, duration, stories.length, onOpenChange]);

  useEffect(() => {
    if (open) {
      setCurrentIndex(0);
      setProgress(0);
    }
  }, [open]);

  const goToPrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(i => i - 1);
      setProgress(0);
    }
  };

  const goToNext = () => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex(i => i + 1);
      setProgress(0);
    } else {
      onOpenChange(false);
    }
  };

  if (!highlight || stories.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 bg-black border-none overflow-hidden">
        <div className="relative aspect-[9/16] max-h-[80vh]">
          {/* Progress Bars */}
          <div className="absolute top-2 left-2 right-2 flex gap-1 z-20">
            {stories.map((_, index) => (
              <div
                key={index}
                className="flex-1 h-0.5 bg-white/30 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-all duration-100"
                  style={{
                    width: index < currentIndex ? '100%' : index === currentIndex ? `${progress}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          {/* Header */}
          <div className="absolute top-6 left-4 right-4 flex items-center justify-between z-20">
            <span className="text-white font-semibold text-sm">{highlight.name}</span>
            <button
              onClick={() => onOpenChange(false)}
              className="text-white p-1"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Story Content */}
          {currentStory && (
            <img
              src={currentStory.media_url}
              alt="Highlight story"
              className="w-full h-full object-cover"
            />
          )}

          {/* Navigation */}
          <button
            onClick={goToPrevious}
            className="absolute left-0 top-0 bottom-0 w-1/3 z-10"
          />
          <button
            onClick={goToNext}
            className="absolute right-0 top-0 bottom-0 w-1/3 z-10"
          />

          {/* Navigation Arrows */}
          {currentIndex > 0 && (
            <button
              onClick={goToPrevious}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-white/70 hover:text-white z-20"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
          )}
          {currentIndex < stories.length - 1 && (
            <button
              onClick={goToNext}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/70 hover:text-white z-20"
            >
              <ChevronRight className="w-8 h-8" />
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
