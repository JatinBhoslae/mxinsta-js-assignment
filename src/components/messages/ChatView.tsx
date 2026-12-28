import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeftIcon, VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Avatar } from '@/components/ui/UserAvatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  useMessages,
  useSendMessage,
  useMarkAsRead,
  useToggleReaction,
  useUnsendMessage,
  useEditMessage,
  useForwardMessage,
  Message,
} from '@/hooks/useMessages';
import { useConversation, useConversations } from '@/hooks/useConversations';
import { useToggleVanishMode } from '@/hooks/useMessageRequests';
import { useQueryClient } from '@tanstack/react-query';
import { usePresence } from '@/hooks/usePresence';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { api } from '@/integrations/api/client';
import { formatDistanceToNow } from 'date-fns';
import {
  Send,
  Phone,
  Video,
  Info,
  Sparkles,
  X,
  CornerUpLeft,
  Mic,
  Forward,
  Play,
  Pause,
  Pencil,
  Trash2,
  EyeOff,
  Zap,
  Image as ImageIcon,
} from 'lucide-react';
import { VideoCall } from './VideoCall';
import { EmojiPickerPopover } from './EmojiPickerPopover';
import { SharedPostPreview } from './SharedPostPreview';
import { toast } from '@/hooks/use-toast';

interface ChatViewProps {
  conversationId: string;
  participant: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
  onBack: () => void;
}

const REACTIONS = ['❤️', '😂', '😮', '😢', '😡', '👍'];

const formatTimer = (totalSeconds: number) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

const ChatView: React.FC<ChatViewProps> = ({ conversationId, participant, onBack }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [newMessage, setNewMessage] = useState('');
  const [showVideoCall, setShowVideoCall] = useState(false);
  const [showConvDetails, setShowConvDetails] = useState(false);
  const [vanishMode, setVanishMode] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);

  // Forward dialog state
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);

  // View-once (photo) state
  const [viewOnce, setViewOnce] = useState(false);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const { data } = await api.auth.getSession();
    if (!data.session) return {};
    return { Authorization: `Bearer ${data.session.access_token}` };
  }, []);

  const { data: messages = [], isLoading } = useMessages(conversationId);
  const { data: conversation } = useConversation(conversationId);
  const { data: allConversations = [] } = useConversations();
  const sendMessage = useSendMessage();
  const markAsRead = useMarkAsRead();
  const toggleReaction = useToggleReaction();
  const toggleVanishMode = useToggleVanishMode();
  const unsendMessage = useUnsendMessage();
  const editMessage = useEditMessage();
  const forwardMessage = useForwardMessage();
  const { isOnline, isTyping, sendTyping, getLastSeen, subscribeToUser } = usePresence();

  const otherIsOnline = isOnline(participant.user_id);
  const otherIsTyping = isTyping(conversationId, participant.user_id);
  const otherLastSeen = getLastSeen(participant.user_id);

  // Subscribe to the other participant's presence updates
  useEffect(() => {
    const unsubscribe = subscribeToUser(participant.user_id);
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [participant.user_id, subscribeToUser]);

  // Sync vanish mode from conversation record
  useEffect(() => {
    setVanishMode(!!conversation?.vanish_mode);
  }, [conversation?.vanish_mode]);

  // Mark messages as read when viewing
  useEffect(() => {
    if (conversationId) {
      markAsRead.mutate(conversationId);
    }
  }, [conversationId, messages.length]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, otherIsTyping]);

  // Close reaction picker on outside click
  useEffect(() => {
    if (!reactionPickerFor) return;
    const handler = () => setReactionPickerFor(null);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [reactionPickerFor]);

  // Cleanup recording resources on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Load full participant list for the conversation-details dialog.
  const [conversationDetails, setConversationDetails] = useState<
    { user_id: string; username: string; display_name: string | null; avatar_url: string | null; is_verified: boolean }[]
  >([]);
  const [conversationDetailsLoading, setConversationDetailsLoading] = useState(false);

  useEffect(() => {
    if (!showConvDetails) return;
    let cancelled = false;
    (async () => {
      setConversationDetailsLoading(true);
      const { data: parts } = await api
        .from('conversation_participants')
        .select('user_id')
        .eq('conversation_id', conversationId);
      const userIds = (parts || []).map((p: any) => p.user_id);
      if (!userIds.length) {
        if (!cancelled) setConversationDetails([]);
        setConversationDetailsLoading(false);
        return;
      }
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, display_name, avatar_url, is_verified')
        .in('user_id', userIds);
      if (!cancelled) {
        setConversationDetails(profiles || []);
        setConversationDetailsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showConvDetails, conversationId]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewMessage(e.target.value);
    sendTyping(conversationId, true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => sendTyping(conversationId, false), 1500);
  };

  // Insert an emoji at the current cursor position in the composer (or append).
  const messageInputRef = useRef<HTMLInputElement | null>(null);
  const handleEmojiSelect = (emoji: string) => {
    const input = messageInputRef.current;
    if (!input) {
      setNewMessage((prev) => prev + emoji);
      return;
    }
    const start = input.selectionStart ?? newMessage.length;
    const end = input.selectionEnd ?? newMessage.length;
    const next = newMessage.slice(0, start) + emoji + newMessage.slice(end);
    setNewMessage(next);
    // Restore cursor after the inserted emoji on the next tick.
    requestAnimationFrame(() => {
      input.focus();
      const pos = start + emoji.length;
      input.setSelectionRange(pos, pos);
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    // If recording, stop and send the voice message
    if (isRecording) {
      await stopAndSendRecording();
      return;
    }
    if (!newMessage.trim()) return;

    sendTyping(conversationId, false);
    await sendMessage.mutateAsync({
      conversationId,
      text: newMessage.trim(),
      replyToId: replyingTo?.id || null,
    });
    setNewMessage('');
    setReplyingTo(null);
  };

  // ---- View-once photo send ----
  const handleSendImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    const filepath = `dm-media/${user.id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`;
    const { error: uploadError } = await api.storage
      .from('dm-media')
      .upload(filepath, file, { contentType: file.type });
    if (uploadError) {
      toast({
        title: 'Photo upload failed',
        description: uploadError.message,
        variant: 'destructive',
      });
      return;
    }
    const { data: urlData } = api.storage.from('dm-media').getPublicUrl(filepath);
    const messageType = file.type.startsWith('video/') ? 'video' : 'image';

    await sendMessage.mutateAsync({
      conversationId,
      text: '',
      messageType,
      mediaUrl: urlData.publicUrl,
      metadata: {},
      ...({ is_view_once: viewOnce } as any),
    } as any);

    // Fetch messages (select('*')) include is_view_once at runtime, but the
    // Message type in useMessages.ts doesn't declare it — refresh so the
    // receiver's gate renders immediately without a hot-code patch to the hook.
    queryClient.invalidateQueries({ queryKey: ['messages', conversationId] });
    queryClient.invalidateQueries({ queryKey: ['conversations', user.id] });
  };

  const handleToggleVanish = () => {
    const next = !vanishMode;
    setVanishMode(next);
    toggleVanishMode.mutate({ conversationId, enabled: next });
  };

  const handleReply = (message: Message) => {
    setReplyingTo(message);
    setReactionPickerFor(null);
  };

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      toggleReaction.mutate({ messageId, emoji, conversationId });
      setReactionPickerFor(null);
    },
    [toggleReaction, conversationId]
  );

  // ---- Voice recording ----
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime((t) => t + 1);
      }, 1000);
    } catch (err) {
      console.error('Failed to start recording', err);
    }
  };

  const stopAndSendRecording = async () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const mediaRecorder = mediaRecorderRef.current;
    if (!mediaRecorder) {
      setIsRecording(false);
      return;
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      mediaRecorder.onstop = () => {
        resolve(new Blob(audioChunksRef.current, { type: 'audio/webm' }));
      };
      mediaRecorder.stop();
    });

    recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordingStreamRef.current = null;
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingTime(0);

    if (!blob || !user?.id) return;

    const filepath = `dm-media/${user.id}/${Date.now()}.webm`;
    const { error: uploadError } = await api.storage
      .from('dm-media')
      .upload(filepath, blob);
    if (uploadError) {
      toast({
        title: 'Voice message failed',
        description: uploadError.message,
        variant: 'destructive',
      });
      return;
    }
    const { data: urlData } = api.storage.from('dm-media').getPublicUrl(filepath);
    await sendMessage.mutateAsync({
      conversationId,
      text: '',
      messageType: 'audio',
      mediaUrl: urlData.publicUrl,
    });
  };

  const cancelRecording = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const mediaRecorder = mediaRecorderRef.current;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null;
      mediaRecorder.stop();
    }
    recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordingStreamRef.current = null;
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecording(false);
    setRecordingTime(0);
  };

  // ---- Forward ----
  const handleForward = async (targetConversationId: string) => {
    if (!forwardingMessage) return;
    const forwardedFromName =
      forwardingMessage.sender?.username || participant.username;
    await forwardMessage.mutateAsync({
      targetConversationId,
      message: forwardingMessage,
      forwardedFromName,
    });
    setForwardingMessage(null);
  };

  // ---- Unsend ----
  const handleUnsend = (message: Message) => {
    unsendMessage.mutate({ messageId: message.id, conversationId });
    setReactionPickerFor(null);
  };

  // ---- Edit ----
  const handleEditMessage = (message: Message, newText: string) => {
    if (!newText.trim()) return;
    editMessage.mutate({ messageId: message.id, conversationId, text: newText.trim() });
    setReactionPickerFor(null);
  };

  // Find the last message sent by the current user (for read receipts)
  const lastOwnMessage = [...messages]
    .reverse()
    .find((m) => m.sender_id === user?.id && !m.is_unsent);

  const activityLabel = otherIsTyping
    ? 'Typing…'
    : otherIsOnline
    ? 'Active now'
    : otherLastSeen
    ? `Active ${formatDistanceToNow(new Date(otherLastSeen))} ago`
    : 'Offline';

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/50 glass-premium">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <button onClick={onBack} className="p-1 btn-press">
              <ChevronLeftIcon className="w-6 h-6" />
            </button>
            <div className="relative">
              <Avatar
                src={participant.avatar_url || undefined}
                alt={participant.username}
                size="sm"
              />
              {otherIsOnline && (
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 ring-2 ring-background" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-1">
                <span className="font-semibold text-sm">{participant.username}</span>
                {participant.is_verified && <VerifiedBadge className="w-3 h-3" />}
              </div>
              <span className="text-xs text-muted-foreground">{activityLabel}</span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={handleToggleVanish}
              className={`p-1 btn-press ${vanishMode ? 'text-primary' : 'text-foreground'}`}
              title="Vanish mode"
              aria-label="Toggle vanish mode"
            >
              <Sparkles className="w-5 h-5" />
            </button>
            <button onClick={() => setShowVideoCall(true)} className="text-foreground btn-press">
              <Phone className="w-5 h-5" />
            </button>
            <button onClick={() => setShowVideoCall(true)} className="text-foreground btn-press">
              <Video className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowConvDetails(true)}
              className="text-foreground btn-press"
              aria-label="Conversation details"
            >
              <Info className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Vanish mode banner */}
      {vanishMode && (
        <div
          className="px-4 py-2 text-center text-xs font-medium text-white animate-fade-in"
          style={{
            background: 'linear-gradient(90deg, #262626 0%, #111111 50%, #262626 100%)',
          }}
        >
          Vanish mode is on — messages disappear after they're seen.
          <button
            onClick={handleToggleVanish}
            className="ml-2 underline font-semibold hover:opacity-80"
          >
            Turn off
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        className={`flex-1 overflow-y-auto p-4 space-y-4 ${vanishMode ? 'bg-black/40' : ''}`}
        onClick={() => setReactionPickerFor(null)}
      >
        {/* Profile info at top */}
        <div className="flex flex-col items-center py-8 space-y-2">
          <Avatar
            src={participant.avatar_url || undefined}
            alt={participant.username}
            size="lg"
          />
          <div className="text-center">
            <div className="flex items-center justify-center gap-1">
              <span className="font-semibold">{participant.display_name}</span>
              {participant.is_verified && <VerifiedBadge className="w-4 h-4" />}
            </div>
            <span className="text-sm text-muted-foreground">@{participant.username}</span>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
          </div>
        ) : (
          messages.map((message, index) => {
            const prevMessage = messages[index - 1];
            const showDateDivider =
              !prevMessage ||
              new Date(prevMessage.created_at).toDateString() !==
                new Date(message.created_at).toDateString();

            return (
              <React.Fragment key={message.id}>
                {showDateDivider && (
                  <div className="flex items-center justify-center my-2">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wide">
                      {new Date(message.created_at).toLocaleDateString(undefined, {
                        month: 'long',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                )}
                <MessageBubble
                  message={message}
                  isOwn={message.sender_id === user?.id}
                  vanishMode={vanishMode}
                  currentUserId={user?.id}
                  messages={messages}
                  reactionPickerOpen={reactionPickerFor === message.id}
                  onOpenReactionPicker={(id) => setReactionPickerFor(id)}
                  onReply={handleReply}
                  onToggleReaction={handleToggleReaction}
                  onForward={(msg) => {
                    setForwardingMessage(msg);
                    setReactionPickerFor(null);
                  }}
                  onUnsend={handleUnsend}
                  onEditMessage={handleEditMessage}
                  onClosePicker={() => setReactionPickerFor(null)}
                  authHeaders={authHeaders}
                  isLastOwnMessage={!!lastOwnMessage && lastOwnMessage.id === message.id}
                  lastOwnReadAt={lastOwnMessage?.read_at ?? null}
                />
              </React.Fragment>
            );
          })
        )}
        {otherIsTyping && (
          <div className="flex justify-start animate-fade-in">
            <div className="bg-secondary text-foreground px-4 py-3 rounded-2xl rounded-bl-sm">
              <span className="inline-flex gap-1 items-end h-4">
                <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply preview */}
      {replyingTo && (
        <div className="px-4 py-2 border-t border-border bg-secondary/50 flex items-center gap-2 animate-fade-in">
          <CornerUpLeft className="w-4 h-4 text-muted-foreground shrink-0" />
          <div className="flex-1 min-w-0 border-l-2 border-primary pl-2">
            <div className="text-xs font-semibold text-primary">
              {replyingTo.sender_id === user?.id ? 'You' : participant.username}
            </div>
            <div className="text-xs text-muted-foreground truncate">{replyingTo.text}</div>
          </div>
          <button
            onClick={() => setReplyingTo(null)}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label="Cancel reply"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSend} className="sticky bottom-0 glass-premium border-t border-border/50 p-4">
        {/* Hidden photo/video picker (view-once capable) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleSendImage}
        />
        {isRecording ? (
          <div className="flex items-center gap-3 input-premium rounded-full px-4 py-2">
            <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse shrink-0" />
            <span className="text-sm font-mono tabular-nums text-foreground">
              {formatTimer(recordingTime)}
            </span>
            <span className="text-sm text-muted-foreground">Recording…</span>
            <button
              type="button"
              onClick={cancelRecording}
              className="ml-auto text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendMessage.isPending}
              className="bg-primary text-primary-foreground rounded-full p-2 btn-press disabled:opacity-50"
              aria-label="Send voice message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 input-premium rounded-full px-4 py-2">
            <input
              ref={messageInputRef}
              type="text"
              value={newMessage}
              onChange={handleChange}
              placeholder={vanishMode ? 'Message in vanish mode...' : 'Message...'}
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
            <EmojiPickerPopover onSelect={handleEmojiSelect} />
            <button
              type="button"
              onClick={startRecording}
              className="text-foreground hover:opacity-60 transition-opacity btn-press"
              aria-label="Record voice message"
              title="Record voice message"
            >
              <Mic className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setViewOnce((v) => !v)}
              className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold border transition-colors btn-press ${
                viewOnce
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'text-muted-foreground border-border hover:text-foreground'
              }`}
              aria-label="Toggle view once for next photo"
              aria-pressed={viewOnce}
              title="View once"
            >
              <Zap className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
              1️⃣
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-foreground hover:opacity-60 transition-opacity btn-press"
              aria-label="Send photo"
              title="Send photo"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            <button
              type="submit"
              disabled={!newMessage.trim() || sendMessage.isPending}
              className="bg-primary text-primary-foreground rounded-full p-2 btn-press disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        )}
      </form>

      {/* Forward dialog */}
      <Dialog open={!!forwardingMessage} onOpenChange={(open) => !open && setForwardingMessage(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Forward message</DialogTitle>
            <DialogDescription>Select a conversation to forward this message to.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {allConversations.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No conversations available.</p>
            ) : (
              allConversations.map((conv) => {
                const p = conv.participants[0];
                if (!p) return null;
                return (
                  <button
                    key={conv.id}
                    onClick={() => handleForward(conv.id)}
                    disabled={conv.id === conversationId || forwardMessage.isPending}
                    className="w-full px-2 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors disabled:opacity-50 text-left"
                  >
                    <Avatar
                      src={p.profile.avatar_url || undefined}
                      alt={p.profile.username}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-medium text-sm truncate">{p.profile.username}</span>
                        {p.profile.is_verified && <VerifiedBadge className="w-3 h-3" />}
                      </div>
                      {conv.last_message && (
                        <p className="text-xs text-muted-foreground truncate">{conv.last_message.text}</p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Conversation details dialog */}
      <Dialog open={showConvDetails} onOpenChange={setShowConvDetails}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Conversation details</DialogTitle>
            <DialogDescription>
              {conversationDetails && conversationDetails.length > 2
                ? `Group chat with ${conversationDetails.length} members.`
                : 'People in this conversation.'}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {conversationDetailsLoading ? (
              <p className="text-sm text-muted-foreground text-center py-4">Loading…</p>
            ) : conversationDetails.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No participants found.</p>
            ) : (
              conversationDetails.map((p) => (
                <div key={p.user_id} className="flex items-center gap-3 py-2.5">
                  <Avatar src={p.avatar_url || undefined} alt={p.username} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-medium text-sm truncate">{p.username}</span>
                      {p.is_verified && <VerifiedBadge className="w-3 h-3" />}
                      {p.user_id === user?.id && (
                        <span className="text-xs text-muted-foreground">(you)</span>
                      )}
                    </div>
                    {p.display_name && (
                      <p className="text-xs text-muted-foreground truncate">{p.display_name}</p>
                    )}
                  </div>
                  {p.user_id !== user?.id && (
                    <button
                      onClick={() => {
                        setShowConvDetails(false);
                        navigate(`/profile/${p.user_id}`);
                      }}
                      className="text-xs font-semibold text-primary btn-press"
                    >
                      View profile
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Video call overlay */}
      {showVideoCall && (
        <VideoCall
          conversationId={conversationId}
          otherUserId={participant.user_id}
          otherUsername={participant.username}
          otherAvatar={participant.avatar_url}
          onClose={() => setShowVideoCall(false)}
        />
      )}
    </div>
  );
};

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  vanishMode: boolean;
  currentUserId?: string;
  messages: Message[];
  reactionPickerOpen: boolean;
  onOpenReactionPicker: (id: string) => void;
  onReply: (message: Message) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onForward: (message: Message) => void;
  onUnsend: (message: Message) => void;
  onEditMessage: (message: Message, newText: string) => void;
  onClosePicker: () => void;
  authHeaders: () => Promise<Record<string, string>>;
  isLastOwnMessage: boolean;
  lastOwnReadAt: string | null;
}

const AudioPlayer: React.FC<{ src: string; isOwn: boolean }> = ({ src, isOwn }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      audio.play();
    }
  };

  const formatTime = (s: number) => {
    if (!s || isNaN(s)) return '0:00';
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex items-center gap-2 min-w-[180px] py-0.5">
      <audio
        ref={audioRef}
        src={src}
        onTimeUpdate={() => setProgress(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />
      <button
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
        className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 btn-press"
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </button>
      <div className="flex-1">
        <div className="h-1 rounded-full bg-secondary overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all"
            style={{ width: `${duration ? (progress / duration) * 100 : 0}%` }}
          />
        </div>
        <div className={`text-xs mt-0.5 tabular-nums ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
          {formatTime(progress)} / {formatTime(duration)}
        </div>
      </div>
    </div>
  );
};

const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOwn,
  vanishMode,
  currentUserId,
  messages,
  reactionPickerOpen,
  onOpenReactionPicker,
  onReply,
  onToggleReaction,
  onForward,
  onUnsend,
  onEditMessage,
  onClosePicker,
  authHeaders,
  isLastOwnMessage,
  lastOwnReadAt,
}) => {
  const isSharedPost = message.message_type === 'post' || message.message_type === 'reel';
  const isAudio = message.message_type === 'audio';
  const isUnsent = !!message.is_unsent;
  const isEdited = !!message.is_edited;
  const forwardedFrom = message.metadata?.forwarded_from as string | undefined;

  // ---- View-once gate (photos/videos) ----
  const isViewOnceMedia = !!(message as any).is_view_once &&
    (message.message_type === 'image' || message.message_type === 'video');
  // The sender always sees their own photo normally — no gate.
  const [viewOnceState, setViewOnceState] = useState<'hidden' | 'loading' | 'revealed' | 'expired'>(
    isOwn ? 'revealed' : 'hidden'
  );

  const handleViewOnceTap = async () => {
    if (viewOnceState === 'loading') return;
    setViewOnceState('loading');
    try {
      const headers = await authHeaders();
      const res = await fetch(`${import.meta.env.VITE_API_URL}/data/messages/${message.id}/view`, {
        method: 'POST',
        headers,
      });
      if (res.ok) {
        setViewOnceState('revealed');
      } else if (res.status === 410) {
        setViewOnceState('expired');
      } else {
        // Marking the view failed — keep the gate closed.
        setViewOnceState('hidden');
      }
    } catch {
      setViewOnceState('hidden');
    }
  };

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showActions, setShowActions] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.text);

  const reactions: Record<string, string[]> = message.reactions || {};
  const reactionEntries = Object.entries(reactions).filter(([, uids]) => uids.length > 0);

  const replyToMessage = message.reply_to_id
    ? messages.find((m) => m.id === message.reply_to_id)
    : null;

  const openPicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isUnsent) onOpenReactionPicker(message.id);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isUnsent) onOpenReactionPicker(message.id);
  };

  const handleTouchStart = () => {
    if (isUnsent) return;
    longPressTimer.current = setTimeout(() => {
      onOpenReactionPicker(message.id);
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const saveEdit = () => {
    onEditMessage(message, editText);
    setIsEditing(false);
  };

  const cancelEdit = () => {
    setEditText(message.text);
    setIsEditing(false);
  };

  return (
    <div
      className={`relative flex ${isOwn ? 'justify-end' : 'justify-start'} group animate-fade-in`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      <div className="relative flex flex-col">
        {/* Action / reaction picker */}
        {reactionPickerOpen && !isUnsent && (
          <div
            className="absolute z-20 -top-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 glass-material border border-border rounded-2xl px-2 py-1.5 shadow-lg animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => onToggleReaction(message.id, emoji)}
                  className="text-lg hover:scale-125 transition-transform p-0.5"
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <div className="h-px w-full bg-border" />
            <div className="flex items-center gap-2">
              <button
                onClick={() => onForward(message)}
                className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Forward"
                title="Forward"
              >
                <Forward className="w-4 h-4" />
              </button>
              {isOwn && (
                <>
                  <button
                    onClick={() => {
                      setIsEditing(true);
                      onClosePicker();
                    }}
                    className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Edit"
                    title="Edit"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onUnsend(message)}
                    className="p-1 text-red-500 hover:text-red-600 transition-colors"
                    aria-label="Unsend"
                    title="Unsend"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Reply button (appears on hover) */}
        {showActions && !isUnsent && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onReply(message);
            }}
            className={`absolute top-1/2 -translate-y-1/2 ${isOwn ? '-left-8' : '-right-8'} p-1 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity`}
            aria-label="Reply"
          >
            <CornerUpLeft className="w-4 h-4" />
          </button>
        )}

        <div
          onDoubleClick={handleDoubleClick}
          onClick={openPicker}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className={`max-w-[80%] md:max-w-[60%] px-4 py-2 rounded-2xl cursor-pointer transition-all duration-200 ${
            isOwn
              ? `${vanishMode ? 'bg-primary/80' : 'bg-primary'} text-primary-foreground rounded-br-sm`
              : `${vanishMode ? 'bg-secondary/70' : 'bg-secondary'} text-foreground rounded-bl-sm`
          }`}
        >
          {/* Forwarded label */}
          {forwardedFrom && !isUnsent && (
            <div className={`text-[11px] mb-1 ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
              Forwarded from @{forwardedFrom}
            </div>
          )}

          {/* Quoted reply preview */}
          {replyToMessage && !isUnsent && (
            <div
              className={`mb-1 pl-2 border-l-2 ${isOwn ? 'border-primary-foreground/60' : 'border-primary'} text-xs`}
            >
              <div className={`font-semibold ${isOwn ? 'text-primary-foreground/90' : 'text-primary'}`}>
                {replyToMessage.sender_id === currentUserId ? 'You' : replyToMessage.sender?.username || 'User'}
              </div>
              <div className={`truncate ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                {replyToMessage.text}
              </div>
            </div>
          )}

          {isUnsent ? (
            <p className="text-sm italic text-muted-foreground">Unsent message</p>
          ) : isEditing ? (
            <div className="flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                autoFocus
                className={`w-full bg-transparent border-b ${isOwn ? 'border-primary-foreground/40' : 'border-border'} text-sm focus:outline-none`}
              />
              <div className="flex items-center gap-2 justify-end mt-1">
                <button
                  onClick={cancelEdit}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={!editText.trim()}
                  className="text-xs font-semibold text-primary disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </div>
          ) : isAudio ? (
            message.media_url ? (
              <AudioPlayer src={message.media_url} isOwn={isOwn} />
            ) : (
              <p className="text-sm italic opacity-70">Voice message unavailable</p>
            )
          ) : isSharedPost ? (
            <div className="space-y-1">
              <SharedPostPreview
                postId={(message.metadata?.shared_post_id as string | undefined) ?? message.shared_post_id ?? null}
                reelId={(message.metadata?.shared_reel_id as string | undefined) ?? message.shared_reel_id ?? null}
                fallbackText={message.text}
              />
            </div>
          ) : isViewOnceMedia ? (
            viewOnceState === 'revealed' ? (
              message.message_type === 'video' ? (
                <video
                  src={message.media_url || undefined}
                  controls
                  className="rounded-lg max-w-full max-h-64"
                />
              ) : (
                <img
                  src={message.media_url || undefined}
                  alt="View once media"
                  className="rounded-lg max-w-full max-h-64"
                />
              )
            ) : (
              <div
                className={`relative w-40 h-56 rounded-lg overflow-hidden ${isOwn ? 'bg-black/30' : 'bg-black/10'} flex flex-col items-center justify-center gap-2`}
                onClick={(e) => e.stopPropagation()}
              >
                {viewOnceState === 'expired' ? (
                  <>
                    <EyeOff className="w-8 h-8 opacity-70" />
                    <span className="text-xs font-medium">Photo expired</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-8 h-8 opacity-70" />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleViewOnceTap();
                      }}
                      disabled={viewOnceState === 'loading'}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-full btn-press disabled:opacity-50 ${
                        isOwn ? 'bg-primary-foreground/20' : 'bg-primary text-primary-foreground'
                      }`}
                    >
                      {viewOnceState === 'loading' ? 'Opening…' : 'Tap to view photo'}
                    </button>
                    <span className={`text-[10px] ${isOwn ? 'opacity-70' : 'opacity-60'}`}>
                      <Zap className="w-3 h-3 inline-block -mt-0.5" /> View once
                    </span>
                  </>
                )}
              </div>
            )
          ) : (
            <p className="text-sm">
              {message.text}
              {isEdited && <span className="text-[10px] ml-1 opacity-60">(edited)</span>}
            </p>
          )}
          <span className={`text-[10px] ${isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
            {formatDistanceToNow(new Date(message.created_at), { addSuffix: false })}
          </span>
        </div>

        {/* Read receipt for the last own message */}
        {isLastOwnMessage && !isUnsent && (
          <div className={`text-[10px] text-muted-foreground mt-0.5 ${isOwn ? 'text-right' : 'text-left'}`}>
            {lastOwnReadAt ? 'Seen' : 'Delivered'}
          </div>
        )}

        {/* Reaction counts */}
        {reactionEntries.length > 0 && (
          <div className={`flex flex-wrap gap-1 mt-1 ${isOwn ? 'justify-end' : 'justify-start'}`}>
            {reactionEntries.map(([emoji, uids]) => (
              <span
                key={emoji}
                className={`inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border animate-scale-in ${
                  uids.includes(currentUserId || '')
                    ? 'border-primary text-primary'
                    : 'border-border text-foreground'
                } bg-background`}
              >
                <span>{emoji}</span>
                <span className="text-[10px] font-medium">{uids.length}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatView;
