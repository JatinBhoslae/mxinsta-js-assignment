import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/UserAvatar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useConversations, useCreateConversation } from '@/hooks/useConversations';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { Send, Search, Copy } from 'lucide-react';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId?: string;
  reelId?: string;
  postImage?: string;
  postCaption?: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  postId,
  reelId,
  postImage,
  postCaption,
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: conversations = [], isLoading } = useConversations();
  const createConversation = useCreateConversation();
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState<string | null>(null);

  const filteredConversations = conversations.filter(c =>
    c.participants[0]?.profile?.username?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleShare = async (conversationId: string) => {
    setSending(conversationId);
    try {
      // The messages table uses `text` for the body; shared post/reel
      // references are stored in the JSONB `metadata` column (rendered by
      // ChatView via message_type === 'post' | 'reel').
      const messageData: Record<string, any> = {
        conversation_id: conversationId,
        sender_id: user?.id,
        text: postCaption ? `Shared: ${postCaption.slice(0, 100)}` : 'Shared a post',
        message_type: postId ? 'post' : 'reel',
        metadata: {
          ...(postId ? { shared_post_id: postId } : {}),
          ...(reelId ? { shared_reel_id: reelId } : {}),
        },
      };

      const { error } = await api.from('messages').insert(messageData);
      if (error) throw error;

      // Bump the conversation to the top of the list
      await api
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);

      toast({ title: 'Sent!' });
      onClose();
      navigate('/messages');
    } catch (e: any) {
      toast({ title: 'Failed to share', description: e.message, variant: 'destructive' });
    } finally {
      setSending(null);
    }
  };

  const handleCopyLink = async () => {
    const url = reelId
      ? `${window.location.origin}/reels?reel=${reelId}`
      : postId
        ? `${window.location.origin}/post/${postId}`
        : `${window.location.origin}/reels`;
    navigator.clipboard.writeText(url);
    // Count the share against the reel's shares_count
    if (reelId) {
      try {
        const { data: reel } = await api
          .from('reels')
          .select('shares_count')
          .eq('id', reelId)
          .maybeSingle();
        await api
          .from('reels')
          .update({ shares_count: ((reel as any)?.shares_count ?? 0) + 1 })
          .eq('id', reelId);
      } catch {
        /* non-fatal: link is already copied */
      }
    }
    toast({ title: 'Link copied' });
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="card-premium max-w-sm p-0 gap-0 animate-scale-in overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b border-border">
          <DialogTitle className="text-center text-sm font-semibold">Share</DialogTitle>
        </DialogHeader>

        {/* Post preview */}
        {postImage && (
          <div className="px-4 py-3 border-b border-border flex items-center gap-3">
            <img src={postImage} alt="Post" className="w-12 h-12 rounded object-cover" />
            <p className="text-sm text-muted-foreground line-clamp-2 flex-1 text-balance">
              {postCaption || 'Shared post'}
            </p>
          </div>
        )}

        {/* Search */}
        <div className="px-4 py-3 border-b border-border">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="input-premium pl-9 border-0 transition-colors duration-200"
            />
          </div>
        </div>

        {/* Conversations list */}
        <div className="max-h-64 overflow-y-auto">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full skeleton-premium" />
                  <div className="h-4 w-24 rounded skeleton-premium" />
                </div>
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">No conversations found</p>
              <p className="empty-state-description">Start a chat to share this post.</p>
            </div>
          ) : (
            filteredConversations.map(conv => {
              const participant = conv.participants[0];
              if (!participant) return null;
              return (
                <button
                  key={conv.id}
                  onClick={() => handleShare(conv.id)}
                  disabled={sending === conv.id}
                  className="w-full flex items-center gap-3 px-4 py-2 hover:bg-secondary/60 btn-press transition-colors duration-150 disabled:opacity-50"
                >
                  <Avatar
                    src={participant.profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${participant.profile?.username}`}
                    alt={participant.profile?.username || 'User'}
                    size="sm"
                    className="ring-1 ring-border rounded-full"
                  />
                  <div className="flex-1 text-left">
                    <p className="font-semibold text-sm">{participant.profile?.username}</p>
                    <p className="text-xs text-muted-foreground">{participant.profile?.display_name}</p>
                  </div>
                  {sending === conv.id ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-primary" />
                  ) : (
                    <Send className="w-5 h-5 text-primary" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Copy link */}
        <div className="border-t border-border">
          <button
            onClick={handleCopyLink}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-secondary/60 btn-press transition-colors duration-150"
          >
            <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center">
              <Copy className="w-5 h-5" />
            </div>
            <span className="font-semibold text-sm">Copy link</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
