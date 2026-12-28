import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeftIcon, VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Avatar } from '@/components/ui/UserAvatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useConversations, useCreateConversation } from '@/hooks/useConversations';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useAuth } from '@/contexts/AuthContext';
import {
  useNotesFeed,
  useMyNote,
  useCreateNote,
  useDeleteNote,
  type Note,
} from '@/hooks/useNotes';
import {
  useMessageRequests,
  useAcceptMessageRequest,
  useDeleteMessageRequest,
} from '@/hooks/useMessageRequests';
import { usePresence } from '@/hooks/usePresence';
import { formatDistanceToNow } from 'date-fns';
import { Plus, Check, Trash2, ChevronDown, ChevronUp, MessageCircle, Search, Megaphone, Users } from 'lucide-react';
import ChatView from '@/components/messages/ChatView';
import NewMessageModal from '@/components/messages/NewMessageModal';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

const MAX_NOTE_LENGTH = 60;

const Messages = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: profile } = useCurrentUserProfile();
  const { data: conversations = [], isLoading, error: conversationsError, refetch: refetchConversations } = useConversations();
  const createConversation = useCreateConversation();

  // Notes
  const { data: notesFeed = [] } = useNotesFeed();
  const { data: myNote } = useMyNote();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();

  // Message requests
  const { data: messageRequests = [] } = useMessageRequests();
  const acceptRequest = useAcceptMessageRequest();
  const deleteRequest = useDeleteMessageRequest();

  // Presence / online status for conversation participants
  const { isOnline, subscribeToUser } = usePresence();
  useEffect(() => {
    const userIds = conversations
      .map((c) => c.participants[0]?.user_id)
      .filter((uid): uid is string => !!uid);
    const unsubs = userIds.map((uid) => subscribeToUser(uid));
    return () => {
      unsubs.forEach((u) => u && u());
    };
  }, [conversations, subscribeToUser]);

  // Deep link support: /messages?conversation=<id> opens that conversation
  // directly (used by the Message button on other profiles). Defined as an
  // effect below once handleSelectConversation is in scope.
  const [deeplinkHandled, setDeeplinkHandled] = useState(false);

  const [selectedConversation, setSelectedConversation] = useState<{
    id: string;
    participant: {
      user_id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      is_verified: boolean;
    };
  } | null>(null);
  const [showNewMessage, setShowNewMessage] = useState(false);

  // Note editor dialog state
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [noteText, setNoteText] = useState('');

  // Message requests expanded state
  const [showRequests, setShowRequests] = useState(false);

  // Conversation search (client-side filter)
  const [searchQuery, setSearchQuery] = useState('');

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Client-side filter over usernames / display names / last message text
  const filteredConversations = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const matchesUser = c.participants.some(
        (p) =>
          p.profile?.username?.toLowerCase().includes(q) ||
          p.profile?.display_name?.toLowerCase().includes(q)
      );
      const matchesMessage = c.last_message?.text?.toLowerCase().includes(q);
      return matchesUser || matchesMessage;
    });
  }, [conversations, searchQuery]);

  const handleSelectConversation = (conv: typeof conversations[0]) => {
    const participant = conv.participants[0];
    if (participant) {
      setSelectedConversation({
        id: conv.id,
        participant: {
          user_id: participant.user_id,
          ...participant.profile
        }
      });
    }
  };

  const handleNewMessage = async (userId: string) => {
    const conversationId = await createConversation.mutateAsync(userId);

    // Find or fetch the user's profile
    const existingConv = conversations.find(c =>
      c.participants.some(p => p.user_id === userId)
    );

    if (existingConv) {
      handleSelectConversation(existingConv);
    } else {
      // Refetch will happen, for now just set the conversation id
      setSelectedConversation({
        id: conversationId,
        participant: {
          user_id: userId,
          username: 'User',
          display_name: 'User',
          avatar_url: null,
          is_verified: false
        }
      });
    }
  };

  // Create a group conversation and open it. The modal already creates the
  // group and hands back the conversation id, so we just resolve a display
  // participant and select the conversation.
  const handleSelectGroup = async (conversationId: string) => {
    const conv = conversations.find((c) => c.id === conversationId);
    if (conv) {
      handleSelectConversation(conv);
      return;
    }
    // Fall back to fetching the group's participants if the list hasn't
    // refreshed yet.
    const { data: parts } = await api
      .from('conversation_participants')
      .select('user_id')
      .eq('conversation_id', conversationId);
    const otherIds = (parts || [])
      .map((p: any) => p.user_id)
      .filter((id: string) => id !== user?.id);
    const { data: profiles } = otherIds.length
      ? await api
          .from('profiles')
          .select('user_id, username, display_name, avatar_url, is_verified')
          .in('user_id', otherIds)
      : { data: [] };
    const firstOther = profiles?.[0];
    setSelectedConversation({
      id: conversationId,
      participant: firstOther
        ? {
            user_id: firstOther.user_id,
            username: firstOther.username,
            display_name: firstOther.display_name,
            avatar_url: firstOther.avatar_url || null,
            is_verified: firstOther.is_verified || false,
          }
        : {
            user_id: otherIds[0] || '',
            username: 'Group',
            display_name: 'Group',
            avatar_url: null,
            is_verified: false,
          },
    });
  };

  // Deep link: /messages?conversation=<id> opens that conversation directly
  // (used by the Message button on other profiles).
  useEffect(() => {
    if (deeplinkHandled) return;
    const params = new URLSearchParams(window.location.search);
    const convId = params.get('conversation');
    if (!convId) {
      setDeeplinkHandled(true);
      return;
    }
    const conv = conversations.find((c) => c.id === convId);
    if (conv) {
      handleSelectConversation(conv);
      setDeeplinkHandled(true);
      return;
    }
    // The list may not include it yet; resolve participants directly.
    let cancelled = false;
    (async () => {
      const { data: parts } = await api
        .from('conversation_participants')
        .select('user_id')
        .eq('conversation_id', convId);
      const otherIds = (parts || [])
        .map((p: any) => p.user_id)
        .filter((id: string) => id !== user?.id);
      const { data: profiles } = otherIds.length
        ? await api
            .from('profiles')
            .select('user_id, username, display_name, avatar_url, is_verified')
            .in('user_id', otherIds)
        : { data: [] };
      if (cancelled) return;
      const firstOther = profiles?.[0];
      setSelectedConversation({
        id: convId,
        participant: {
          user_id: firstOther?.user_id || otherIds[0] || '',
          username: firstOther?.username || 'User',
          display_name: firstOther?.display_name || 'User',
          avatar_url: firstOther?.avatar_url || null,
          is_verified: firstOther?.is_verified || false,
        },
      });
      setDeeplinkHandled(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, deeplinkHandled, user?.id]);

  const openNoteEditor = () => {
    setNoteText(myNote?.content || '');
    setNoteDialogOpen(true);
  };

  const handleShareNote = () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    createNote.mutate({ content: trimmed.slice(0, MAX_NOTE_LENGTH) });
    setNoteDialogOpen(false);
    setNoteText('');
  };

  const handleDeleteNote = () => {
    deleteNote.mutate();
    setNoteDialogOpen(false);
    setNoteText('');
  };

  const handleAcceptRequest = (conversationId: string) => {
    acceptRequest.mutate(conversationId);
  };

  const handleDeleteRequest = (conversationId: string) => {
    deleteRequest.mutate(conversationId);
  };

  // Mobile: full-screen chat. Desktop: two-pane below.
  const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
  if (selectedConversation && isMobile) {
    return (
      <ChatView
        conversationId={selectedConversation.id}
        participant={selectedConversation.participant}
        onBack={() => setSelectedConversation(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      <div className="w-full md:max-w-[400px] md:border-r md:border-border flex flex-col">
      <header className="sticky top-0 z-40 glass-premium border-b border-border/50">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="p-1 btn-press md:hidden">
              <ChevronLeftIcon className="w-6 h-6" />
            </button>
            <h1 className="text-xl font-semibold text-balance">Messages</h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/channels')}
              className="text-primary text-sm font-semibold btn-press flex items-center gap-1"
              aria-label="Channels"
            >
              <Megaphone className="w-4 h-4" /> Channels
            </button>
            <button
              onClick={() => setShowNewMessage(true)}
              className="text-primary text-sm font-semibold btn-press"
            >
              New
            </button>
          </div>
        </div>
      </header>

      {/* Search */}
      <div className="px-4 py-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full input-premium rounded-lg py-2 pl-10 pr-4 text-sm placeholder:text-muted-foreground focus:outline-none transition-colors duration-200"
          />
        </div>
      </div>

      {/* Notes section */}
      <div className="px-2 py-3 border-b border-border">
        <div className="flex gap-3 overflow-x-auto no-scrollbar px-2">
          {/* User's own note slot */}
          <button
            onClick={openNoteEditor}
            className="min-w-[60px] flex flex-col items-center gap-1 shrink-0 active:scale-95 transition-transform duration-150"
          >
            <div className="relative">
              <Avatar
                src={profile?.avatar_url || ''}
                alt={profile?.username || 'You'}
                size="md"
              />
              {/* speech bubble indicator */}
              <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-background rounded-full p-[2px]">
                <div className="bg-primary rounded-full w-5 h-5 flex items-center justify-center">
                  {myNote ? (
                    <svg className="w-3 h-3 text-primary-foreground" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
                    </svg>
                  ) : (
                    <Plus className="w-3 h-3 text-primary-foreground" />
                  )}
                </div>
              </div>
            </div>
            <span className="text-xs font-medium mt-2 max-w-[72px] truncate w-full text-center">
              {profile?.username || 'You'}
            </span>
            <span className="text-xs text-muted-foreground max-w-[72px] truncate w-full text-center">
              {myNote ? myNote.content : 'Add note'}
            </span>
          </button>

          {/* Other people's notes */}
          {notesFeed.map((note: Note) => (
            <button
              key={note.id}
              className="min-w-[60px] flex flex-col items-center gap-1 shrink-0 active:scale-95 transition-transform duration-150"
            >
              <div className="relative">
                <Avatar
                  src={note.avatar_url || ''}
                  alt={note.username || 'User'}
                  size="md"
                />
                {/* speech bubble indicator */}
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-background rounded-full p-[2px]">
                  <div className="bg-secondary rounded-full w-5 h-5 flex items-center justify-center border border-border">
                    <svg className="w-3 h-3 text-foreground" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
                    </svg>
                  </div>
                </div>
              </div>
              <span className="text-xs font-medium mt-2 max-w-[72px] truncate w-full text-center">
                {note.username}
              </span>
              <span className="text-xs text-muted-foreground max-w-[72px] truncate w-full text-center">
                {note.content}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Message Requests section */}
      {messageRequests.length > 0 && (
        <div className="border-b border-border">
          <button
            onClick={() => setShowRequests(s => !s)}
            className="w-full px-4 py-3 flex items-center justify-between hover:bg-muted/30 transition-colors duration-150"
          >
            <div className="flex items-center gap-2">
              <span className="font-semibold">Message requests</span>
              {messageRequests.length > 0 && (
                <span className="bg-primary text-primary-foreground text-xs font-semibold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center">
                  {messageRequests.length}
                </span>
              )}
            </div>
            {showRequests ? (
              <ChevronUp className="w-5 h-5 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-5 h-5 text-muted-foreground" />
            )}
          </button>

          {showRequests && (
            <div className="pb-2">
              {messageRequests.map((req) => (
                <div
                  key={req.request_id}
                  className="px-4 py-3 flex items-center gap-3"
                >
                  <Avatar
                    src={req.avatar_url || ''}
                    alt={req.username}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-medium truncate">{req.username}</span>
                      {req.is_verified && <VerifiedBadge className="w-4 h-4" />}
                    </div>
                    {req.last_message && (
                      <p className="text-sm text-muted-foreground truncate">
                        {req.last_message}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleAcceptRequest(req.conversation_id)}
                      disabled={acceptRequest.isPending}
                      className="bg-primary text-primary-foreground text-sm font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      Accept
                    </button>
                    <button
                      onClick={() => handleDeleteRequest(req.conversation_id)}
                      disabled={deleteRequest.isPending}
                      className="text-red-500 hover:bg-red-500/10 text-sm font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Messages label */}
      <div className="px-4 py-2">
        <span className="font-semibold">Messages</span>
      </div>

      {/* Conversations list */}
      <div className="pb-20">
        {isLoading ? (
          <div className="px-4 py-3 space-y-4">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full skeleton-premium shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-1/2 skeleton-premium rounded-full" />
                  <div className="h-3 w-3/4 skeleton-premium rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : conversationsError ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <MessageCircle className="w-7 h-7" />
            </div>
            <h3 className="empty-state-title">Couldn't load messages</h3>
            <p className="empty-state-description">Check your connection and try again.</p>
            <button
              onClick={() => refetchConversations()}
              className="bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg btn-press mt-2"
            >
              Retry
            </button>
          </div>
        ) : filteredConversations.length === 0 ? (
          searchQuery ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <Search className="w-7 h-7" />
              </div>
              <h3 className="empty-state-title">No results</h3>
              <p className="empty-state-description">No conversations match "{searchQuery}".</p>
            </div>
          ) : (
          <div className="empty-state">
            <div className="empty-state-icon">
              <MessageCircle className="w-7 h-7" />
            </div>
            <h3 className="empty-state-title">Your Messages</h3>
            <p className="empty-state-description">Send private photos and messages to a friend or group.</p>
            <button
              onClick={() => setShowNewMessage(true)}
              className="bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg btn-press mt-2"
            >
              Send message
            </button>
          </div>
          )
        ) : (
          filteredConversations.map((conversation, index) => {
            const isGroup = conversation.participants.length > 1;
            const participant = conversation.participants[0];
            if (!participant) return null;
            const participantOnline = !isGroup && isOnline(participant.user_id);
            const isActive = selectedConversation?.id === conversation.id;
            const isUnread = conversation.unread_count > 0;
            const groupNames = conversation.participants
              .map((p) => p.profile?.username)
              .filter(Boolean)
              .join(', ');

            return (
              <button
                key={conversation.id}
                onClick={() => handleSelectConversation(conversation)}
                style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                className={`w-full px-4 py-3 flex items-center gap-3 transition-colors duration-150 btn-press stagger-item ${
                  isActive
                    ? 'bg-secondary'
                    : isUnread
                    ? 'bg-secondary/50 hover:bg-secondary/70'
                    : 'hover:bg-secondary/50'
                }`}
              >
                <div className="relative shrink-0">
                  {isGroup ? (
                    <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center ring-1 ring-border">
                      <Users className="w-6 h-6 text-muted-foreground" />
                    </div>
                  ) : (
                    <>
                      <Avatar
                        src={participant.profile.avatar_url || undefined}
                        alt={participant.profile.username}
                        size="md"
                        className="ring-1 ring-border"
                      />
                      {/* Online indicator */}
                      {participantOnline && (
                        <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-background" />
                      )}
                    </>
                  )}
                </div>

                <div className="flex-1 min-w-0 text-left">
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-sm truncate">
                      {isGroup ? groupNames : participant.profile.username}
                    </span>
                    {!isGroup && participant.profile.is_verified && (
                      <VerifiedBadge className="w-4 h-4 shrink-0" />
                    )}
                  </div>
                  {isGroup ? (
                    conversation.last_message && (
                      <div className="flex items-center gap-1 text-sm">
                        <span className="text-muted-foreground truncate">
                          {conversation.last_message.sender_id === user?.id && 'You: '}
                          {conversation.last_message.text}
                        </span>
                        <span className="text-muted-foreground shrink-0">·</span>
                        <span className="text-xs text-muted-foreground shrink-0">
                          {formatDistanceToNow(new Date(conversation.last_message.created_at), { addSuffix: false })}
                        </span>
                      </div>
                    )
                  ) : participantOnline ? (
                    <span className="text-xs text-muted-foreground">Active now</span>
                  ) : (
                    conversation.last_message && (
                      <div className="flex items-center gap-1 text-sm">
                        <span className="text-muted-foreground truncate">
                          {conversation.last_message.sender_id === user?.id && 'You: '}
                          {conversation.last_message.text}
                        </span>
                        <span className="text-muted-foreground shrink-0">·</span>
                        <span className="text-xs text-muted-foreground shrink-0">
                          {formatDistanceToNow(new Date(conversation.last_message.created_at), { addSuffix: false })}
                        </span>
                      </div>
                    )
                  )}
                </div>

                {isUnread && (
                  <span className="bg-primary text-primary-foreground text-xs font-semibold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center tabular-nums shrink-0">
                    {conversation.unread_count}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      </div>

      {/* Desktop chat panel */}
      <div className="hidden md:flex flex-1 flex-col">
        {selectedConversation ? (
          <ChatView
            conversationId={selectedConversation.id}
            participant={selectedConversation.participant}
            onBack={() => setSelectedConversation(null)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6 empty-state">
            <div className="empty-state-icon">
              <MessageCircle className="w-9 h-9" />
            </div>
            <h2 className="empty-state-title">Your messages</h2>
            <p className="empty-state-description">Send private photos and messages to a friend or group.</p>
            <button
              onClick={() => setShowNewMessage(true)}
              className="bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg btn-press mt-2"
            >
              Send message
            </button>
          </div>
        )}
      </div>

      {/* New Message Modal */}
      <NewMessageModal
        open={showNewMessage}
        onClose={() => setShowNewMessage(false)}
        onSelectUser={handleNewMessage}
        onSelectGroup={handleSelectGroup}
      />

      {/* Note editor dialog */}
      <Dialog open={noteDialogOpen} onOpenChange={setNoteDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{myNote ? 'Edit your note' : 'Add a note'}</DialogTitle>
            <DialogDescription>
              Share what you're up to. Notes disappear after 24 hours.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-3 py-2">
            <Avatar
              src={profile?.avatar_url || ''}
              alt={profile?.username || 'You'}
              size="sm"
            />
            <div className="flex-1">
              <span className="font-semibold text-sm">{profile?.username}</span>
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value.slice(0, MAX_NOTE_LENGTH))}
                placeholder="Share a note..."
                maxLength={MAX_NOTE_LENGTH}
                rows={3}
                className="mt-1 w-full bg-secondary rounded-lg p-2 text-sm resize-none focus:outline-none"
                autoFocus
              />
              <div className="text-xs text-muted-foreground text-right mt-1">
                {noteText.length}/{MAX_NOTE_LENGTH}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            {myNote ? (
              <button
                onClick={handleDeleteNote}
                disabled={deleteNote.isPending}
                className="text-red-500 hover:bg-red-500/10 text-sm font-semibold px-3 py-2 rounded-lg disabled:opacity-50"
              >
                Delete note
              </button>
            ) : (
              <span />
            )}
            <button
              onClick={handleShareNote}
              disabled={!noteText.trim() || createNote.isPending}
              className="bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg disabled:opacity-50"
            >
              Share
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Messages;
