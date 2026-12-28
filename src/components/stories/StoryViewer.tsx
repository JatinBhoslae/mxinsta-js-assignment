import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, Heart, Send, Star } from 'lucide-react';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { GroupedStories, StoryWithProfile } from '@/hooks/useStories';
import { useCreateConversation } from '@/hooks/useConversations';
import { useAuth } from '@/contexts/AuthContext';
import { StickerOverlay, Sticker } from '@/components/stories/StoryStickers';
import { api } from '@/integrations/api/client';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';

interface StoryViewerProps {
  stories: GroupedStories[];
  initialUserIndex: number;
  onClose: () => void;
  onMarkViewed: (storyId: string) => void;
}

export const StoryViewer: React.FC<StoryViewerProps> = ({
  stories,
  initialUserIndex,
  onClose,
  onMarkViewed,
}) => {
  const { user } = useAuth();
  const createConversation = useCreateConversation();
  const navigate = useNavigate();

  const [currentUserIndex, setCurrentUserIndex] = useState(initialUserIndex);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [hasLiked, setHasLiked] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  // Stickers fetched from the story_stickers table for the current story
  const [dbStickers, setDbStickers] = useState<Sticker[]>([]);
  // Add Yours prompt info for the current story
  const [addYoursPrompt, setAddYoursPrompt] = useState<{ promptId: string; text: string; count: number } | null>(null);
  const progressInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const currentUserStories = stories[currentUserIndex];
  const currentStory = currentUserStories?.stories[currentStoryIndex];
  const duration = (currentStory?.duration || 5) * 1000; // Convert to ms

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUserStories?.username}`;

  // Extract stickers from story data if present (story.stickers or story.sticker_data)
  // and merge with stickers fetched from the story_stickers table.
  const storyStickers: Sticker[] = React.useMemo(() => {
    if (!currentStory) return [];
    const raw = (currentStory as any).stickers || (currentStory as any).sticker_data;
    const inline: Sticker[] = Array.isArray(raw) ? (raw as Sticker[]) : [];
    // DB stickers take precedence; merge by id (inline first, then DB additions)
    const inlineIds = new Set(inline.map(s => s.id).filter(Boolean));
    const dbAdditions = dbStickers.filter(s => !s.id || !inlineIds.has(s.id));
    return [...inline, ...dbAdditions];
  }, [currentStory, dbStickers]);

  // Current story ID (used as a dependency to avoid infinite loops)
  const currentStoryId = currentStory?.id;

  // Fetch stickers from the story_stickers table whenever the current story changes
  useEffect(() => {
    if (!currentStoryId) {
      setDbStickers([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await api
          .from('story_stickers')
          .select('*')
          .eq('story_id', currentStoryId);
        if (error) throw error;
        if (!cancelled && Array.isArray(data)) {
          setDbStickers(data as Sticker[]);
        }
      } catch (err) {
        // Table or field may not exist — fail gracefully
        if (!cancelled) setDbStickers([]);
      }
    })();
    return () => { cancelled = true; };
  }, [currentStoryId]);

  // Fetch Add Yours prompt info if the story has add_yours_prompt_id
  useEffect(() => {
    const promptId = (currentStory as any)?.add_yours_prompt_id;
    if (!promptId) {
      setAddYoursPrompt(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // Fetch the prompt text
        const { data: promptRow, error: promptErr } = await api
          .from('story_add_yours')
          .select('prompt_text')
          .eq('id', promptId)
          .single();
        if (promptErr) throw promptErr;
        const text = (promptRow as any)?.prompt_text || 'Add yours';

        // Count responses: stories that share this add_yours_prompt_id
        let count = 0;
        try {
          const { data: respData } = await api
            .from('stories')
            .select('id')
            .eq('add_yours_prompt_id', promptId);
          count = Array.isArray(respData) ? respData.length : 0;
        } catch {}

        if (!cancelled) {
          setAddYoursPrompt({ promptId, text, count });
        }
      } catch (err) {
        // Table/field may not exist — fail gracefully
        if (!cancelled) setAddYoursPrompt(null);
      }
    })();
    return () => { cancelled = true; };
  }, [currentStoryId, currentStory]);

  // Mark story as viewed - use story ID as dependency to avoid infinite loops
  const currentStoryViewed = currentStory?.hasViewed;
  useEffect(() => {
    if (currentStoryId && !currentStoryViewed) {
      onMarkViewed(currentStoryId);
    }
  }, [currentStoryId, currentStoryViewed, onMarkViewed]);

  // Reset like state when story changes
  useEffect(() => {
    setHasLiked(false);
    setShowHeartBurst(false);
    setReplyText('');
  }, [currentStoryId, currentUserIndex]);

  // Progress timer
  useEffect(() => {
    if (isPaused) return;

    const startTime = Date.now();
    const startProgress = progress;

    progressInterval.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const newProgress = startProgress + (elapsed / duration) * 100;

      if (newProgress >= 100) {
        goToNextStory();
      } else {
        setProgress(newProgress);
      }
    }, 50);

    return () => {
      if (progressInterval.current) {
        clearInterval(progressInterval.current);
      }
    };
  }, [currentStoryIndex, currentUserIndex, isPaused, duration]);

  const goToNextStory = useCallback(() => {
    setProgress(0);
    
    if (currentStoryIndex < currentUserStories.stories.length - 1) {
      // Next story in same user
      setCurrentStoryIndex(prev => prev + 1);
    } else if (currentUserIndex < stories.length - 1) {
      // Next user
      setCurrentUserIndex(prev => prev + 1);
      setCurrentStoryIndex(0);
    } else {
      // End of all stories
      onClose();
    }
  }, [currentStoryIndex, currentUserIndex, currentUserStories?.stories.length, stories.length, onClose]);

  const goToPrevStory = useCallback(() => {
    setProgress(0);
    
    if (currentStoryIndex > 0) {
      // Previous story in same user
      setCurrentStoryIndex(prev => prev - 1);
    } else if (currentUserIndex > 0) {
      // Previous user
      setCurrentUserIndex(prev => prev - 1);
      const prevUserStories = stories[currentUserIndex - 1];
      setCurrentStoryIndex(prevUserStories.stories.length - 1);
    }
  }, [currentStoryIndex, currentUserIndex, stories]);

  // Keyboard navigation (desktop)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goToNextStory();
      else if (e.key === 'ArrowLeft') goToPrevStory();
      else if (e.key === 'Escape') onClose();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goToNextStory, goToPrevStory, onClose]);

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent | React.MouseEvent) => {
    setIsPaused(false);
  };

  const handleTap = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const width = rect.width;

    if (x < width / 3) {
      goToPrevStory();
    } else if (x > (width * 2) / 3) {
      goToNextStory();
    }
  };

  // Send a story reply message via DM (creates/reuses conversation with story author)
  const sendStoryReply = async (text: string) => {
    if (!user?.id || !currentStory) return;
    const authorId = currentStory.user_id;
    if (authorId === user.id) return; // Don't reply to own story

    setIsSending(true);
    try {
      // Create or reuse conversation with the story author
      const conversationId = await createConversation.mutateAsync(authorId);

      // Insert message with type 'story_reply' and metadata referencing the story
      const { error } = await api.from('messages').insert({
        conversation_id: conversationId,
        sender_id: user.id,
        text,
        message_type: 'story_reply',
        metadata: {
          story_id: currentStory.id,
          story_media_url: currentStory.media_url,
          story_media_type: currentStory.media_type,
        },
      });

      if (error) throw error;

      // Bump conversation updated_at
      await api
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);
    } catch (err) {
      console.error('Failed to send story reply:', err);
    } finally {
      setIsSending(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const text = replyText.trim();
    if (!text || isSending) return;
    await sendStoryReply(text);
    setReplyText('');
  };

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasLiked || isSending) return;
    setHasLiked(true);
    setShowHeartBurst(true);
    setTimeout(() => setShowHeartBurst(false), 800);
    await sendStoryReply('❤️');
  };

  const handleStickerRespond = async (response: any, sticker?: Sticker) => {
    if (!currentStory) return;
    // Send sticker response as a story reply with metadata
    if (!user?.id || currentStory.user_id === user.id) return;

    // Update sticker data in the DB (e.g. poll vote counts)
    if (sticker?.id && sticker.sticker_type === 'poll' && response?.optionIndex !== undefined) {
      try {
        // Read current data, increment the voted option's count, then persist
        const { data: row } = await api
          .from('story_stickers')
          .select('data')
          .eq('id', sticker.id)
          .single();
        const currentData = (row as any)?.data || sticker.data;
        const options = Array.isArray(currentData?.options) ? [...currentData.options] : [];
        if (options[response.optionIndex]) {
          options[response.optionIndex] = {
            ...options[response.optionIndex],
            votes: (options[response.optionIndex].votes || 0) + 1,
          };
        }
        await api
          .from('story_stickers')
          .update({ data: { ...currentData, options } })
          .eq('id', sticker.id);
        // Update local state so the UI reflects the new vote counts immediately
        setDbStickers(prev =>
          prev.map(s => (s.id === sticker.id ? { ...s, data: { ...currentData, options } } : s))
        );
      } catch (err) {
        // Fail gracefully if the table/columns don't exist
        console.error('Failed to update poll sticker data:', err);
      }
    }

    try {
      const conversationId = await createConversation.mutateAsync(currentStory.user_id);
      await api.from('messages').insert({
        conversation_id: conversationId,
        sender_id: user.id,
        text: JSON.stringify(response),
        message_type: 'story_reply',
        metadata: {
          story_id: currentStory.id,
          sticker_response: response,
        },
      });
      await api
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);
    } catch (err) {
      console.error('Failed to send sticker response:', err);
    }
  };

  if (!currentStory) return null;

  const isVideo = currentStory.media_type === 'video';
  const isOwnStory = currentStory.user_id === user?.id;

  return (
    <div className="fixed inset-0 z-[100] bg-black flex items-center justify-center">
      {/* Story content */}
      <div 
        className="relative w-full h-full max-w-md mx-auto"
        onMouseDown={handleTouchStart}
        onMouseUp={handleTouchEnd}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={handleTap}
      >
        {/* Progress bars */}
        <div className="absolute top-0 left-0 right-0 z-20 flex gap-1 p-2 pt-4">
          {currentUserStories.stories.map((_, index) => (
            <div key={index} className="flex-1 h-0.5 bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all duration-100"
                style={{
                  width: index < currentStoryIndex 
                    ? '100%' 
                    : index === currentStoryIndex 
                      ? `${progress}%` 
                      : '0%'
                }}
              />
            </div>
          ))}
        </div>

        {/* Close friends indicator (Feature 4) */}
        {(currentStory as any)?.is_close_friends && (
          <div className="absolute top-20 left-4 z-20">
            <span className="inline-flex items-center gap-1 bg-green-500/90 text-white text-xs rounded-full px-3 py-1">
              <Star className="w-3 h-3 fill-white" />
              Close friends
            </span>
          </div>
        )}

        {/* Header */}
        <div className="absolute top-8 left-0 right-0 z-20 flex items-center justify-between px-4 py-2">
          <div className="flex items-center gap-3">
            <Avatar
              src={currentUserStories.avatarUrl || defaultAvatar}
              alt={currentUserStories.username}
              size="sm"
            />
            <div className="flex flex-col">
              <div className="flex items-center gap-1">
                <span className="text-white text-sm font-semibold">
                  {currentUserStories.username}
                </span>
                {currentUserStories.isVerified && (
                  <VerifiedBadge className="w-4 h-4 text-white" />
                )}
              </div>
              <span className="text-white/70 text-xs">
                {formatDistanceToNow(new Date(currentStory.created_at), { addSuffix: true })}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={(e) => { e.stopPropagation(); setIsPaused(!isPaused); }}
              className="text-white"
            >
              {isPaused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
            </button>
            {isVideo && (
              <button 
                onClick={(e) => { e.stopPropagation(); setIsMuted(!isMuted); }}
                className="text-white"
              >
                {isMuted ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
              </button>
            )}
            <button 
              onClick={(e) => { e.stopPropagation(); onClose(); }}
              className="text-white"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Media */}
        <div className="absolute inset-0 flex items-center justify-center bg-black">
          {isVideo ? (
            <video
              ref={videoRef}
              src={currentStory.media_url}
              className="w-full h-full object-contain"
              autoPlay
              loop
              muted={isMuted}
              playsInline
            />
          ) : (
            <img
              src={currentStory.media_url}
              alt="Story"
              className="w-full h-full object-contain"
            />
          )}
        </div>

        {/* Sticker overlays */}
        {storyStickers.length > 0 && (
          <div className="absolute inset-0 z-10 pointer-events-none">
            {storyStickers.map((sticker, index) => (
              <div
                key={sticker.id || index}
                className="absolute pointer-events-auto"
                style={{
                  left: `${sticker.position_x ?? 50}%`,
                  top: `${sticker.position_y ?? 60}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <StickerOverlay sticker={sticker} onRespond={handleStickerRespond} />
              </div>
            ))}
          </div>
        )}

        {/* Add Yours sticker overlay (Feature 2) — driven by the story's add_yours_prompt_id */}
        {addYoursPrompt && (
          <div className="absolute inset-0 z-10 pointer-events-none">
            <div
              className="absolute pointer-events-auto"
              style={{ left: '50%', bottom: '90px', transform: 'translateX(-50%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => navigate('/create', { state: { addYoursPromptId: addYoursPrompt.promptId } })}
                className="bg-black/60 backdrop-blur-md rounded-2xl px-4 py-2 text-sm font-semibold text-white hover:bg-black/70 flex items-center gap-1.5"
              >
                <span>➕</span>
                <span>Add Yours: {addYoursPrompt.text}</span>
                {addYoursPrompt.count > 0 && (
                  <span className="text-white/60 text-xs ml-1">{addYoursPrompt.count}</span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Heart burst animation on like */}
        {showHeartBurst && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
            <Heart
              className="w-24 h-24 text-white fill-red-500 animate-ping"
              style={{ animationDuration: '0.8s' }}
            />
          </div>
        )}

        {/* Navigation hints */}
        <div className="absolute inset-y-0 left-0 w-1/3" />
        <div className="absolute inset-y-0 right-0 w-1/3" />

        {/* Side navigation arrows (desktop) */}
        {currentUserIndex > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); goToPrevStory(); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/20 rounded-full flex items-center justify-center text-white hidden md:flex"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {currentUserIndex < stories.length - 1 && (
          <button
            onClick={(e) => { e.stopPropagation(); goToNextStory(); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/20 rounded-full flex items-center justify-center text-white hidden md:flex"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Reply input bar (bottom) - Instagram style */}
        {!isOwnStory && (
          <div className="absolute bottom-0 left-0 right-0 z-20 px-4 pb-6 pt-2 bg-gradient-to-t from-black/60 to-transparent">
            <form onSubmit={handleSendReply} className="flex items-center gap-2">
              {/* "Aa" text-mode toggle button (visual only) */}
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 w-9 h-9 rounded-full border border-white/40 text-white/90 text-xs font-semibold flex items-center justify-center hover:bg-white/10 transition-colors"
                aria-label="Text mode"
                title="Text mode"
              >
                Aa
              </button>

              {/* Reply input */}
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => { e.stopPropagation(); setReplyText(e.target.value); }}
                  onClick={(e) => { e.stopPropagation(); setIsPaused(true); }}
                  onFocus={(e) => { e.stopPropagation(); setIsPaused(true); }}
                  onBlur={(e) => { e.stopPropagation(); setIsPaused(false); }}
                  placeholder="Send message"
                  className="w-full bg-white/10 backdrop-blur-md text-white text-sm placeholder:text-white/60 rounded-full pl-4 pr-10 py-2.5 border border-white/30 focus:outline-none focus:border-white/60 focus:bg-white/15 transition-colors"
                  maxLength={1000}
                />
                {replyText.trim() && (
                  <button
                    type="submit"
                    onClick={(e) => e.stopPropagation()}
                    disabled={isSending}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white text-black flex items-center justify-center disabled:opacity-50"
                    aria-label="Send"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Heart / like button */}
              <button
                type="button"
                onClick={handleLike}
                disabled={isSending || hasLiked}
                className={cn(
                  "shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-transform active:scale-90",
                  hasLiked ? "text-red-500" : "text-white hover:text-red-400"
                )}
                aria-label="Like story"
                title="Like"
              >
                <Heart className={cn("w-6 h-6", hasLiked && "fill-red-500")} />
              </button>
            </form>
          </div>
        )}

        {/* Own story - show view count / status instead of reply bar */}
        {isOwnStory && (
          <div className="absolute bottom-0 left-0 right-0 z-20 px-4 pb-6 pt-2 bg-gradient-to-t from-black/60 to-transparent">
            <div className="flex items-center justify-center gap-2 text-white/80 text-sm">
              <span className="font-medium">Your story</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
