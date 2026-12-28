import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Megaphone, Search, Users, Plus, Hash, BarChart3, Send } from 'lucide-react';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import {
  useMyChannels,
  useDiscoverChannels,
  useCreateChannel,
  useJoinChannel,
  useChannel,
  useChannelMessages,
  useSendChannelMessage,
  type BroadcastChannel,
} from '@/hooks/useFeatures';

const BroadcastChannels: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [openChannelId, setOpenChannelId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [messageText, setMessageText] = useState('');

  const myChannels = useMyChannels();
  const discover = useDiscoverChannels();
  const createChannel = useCreateChannel();
  const joinChannel = useJoinChannel();
  const channel = useChannel(openChannelId);
  const messages = useChannelMessages(openChannelId);
  const sendMessage = useSendChannelMessage(openChannelId);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const ch = await createChannel.mutateAsync({ name: newName.trim(), description: newDesc.trim() || undefined });
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      setOpenChannelId(ch.id);
    } catch {
      // error toast handled globally
    }
  };

  const handleSend = async () => {
    if (!messageText.trim()) return;
    await sendMessage.mutateAsync({ text: messageText.trim() });
    setMessageText('');
  };

  // ---- Channel detail view ----
  if (openChannelId) {
    const ch = channel.data;
    const isOwner = ch?.my_role === 'owner';
    return (
      <div className="min-h-screen bg-background pb-20">
        <header className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border">
          <div className="flex items-center gap-3 p-3">
            <Button variant="ghost" size="icon" onClick={() => setOpenChannelId(null)} aria-label="Back">
              <ChevronLeft className="w-5 h-5" />
            </Button>
            <Avatar src={ch?.avatar_url || undefined} alt={ch?.name || 'Channel'} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm truncate">{ch?.name || '…'}</p>
              <p className="text-xs text-muted-foreground">{ch?.member_count ?? 0} members</p>
            </div>
          </div>
        </header>

        <div className="max-w-xl mx-auto px-3 py-4 space-y-3">
          {(messages.data ?? []).slice().reverse().map((m) => (
            <div key={m.id} className="flex gap-2">
              <Avatar src={m.avatar_url || undefined} alt={m.username} size="xs" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">
                  {m.display_name || m.username} · {new Date(m.created_at).toLocaleDateString()}
                </p>
                {m.message_type === 'poll' && m.poll ? (
                  <div className="mt-1 p-3 rounded-xl border border-border bg-muted/40 space-y-2">
                    <p className="text-sm font-medium">{m.poll.question}</p>
                    {m.poll.options.map((o, i) => (
                      <button
                        key={i}
                        className="w-full text-left text-sm px-3 py-2 rounded-lg border border-border hover:bg-accent transition-colors"
                        onClick={async () => {
                          try {
                            const { data: sessionData } = await api.auth.getSession();
                            const token = sessionData?.session?.access_token;
                            await fetch(`${import.meta.env.VITE_API_URL || ''}/broadcast-messages/${m.id}/vote`, {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                              },
                              body: JSON.stringify({ option_index: i }),
                            });
                          } catch {
                            // vote errors are non-fatal in the UI
                          }
                        }}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm whitespace-pre-wrap break-words">{m.text || m.link_url}</p>
                )}
              </div>
            </div>
          ))}
          {messages.data?.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-10">
              {isOwner ? 'Share your first update with the channel.' : 'No messages yet.'}
            </p>
          )}
        </div>

        {isOwner && (
          <div className="fixed bottom-16 left-0 right-0 border-t border-border bg-background/95 backdrop-blur p-3">
            <div className="max-w-xl mx-auto flex gap-2">
              <Input
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Send a message to everyone…"
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              />
              <Button size="icon" onClick={handleSend} disabled={!messageText.trim() || sendMessage.isPending} aria-label="Send">
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Channel list view ----
  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border">
        <div className="flex items-center gap-3 p-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Back">
            <ChevronLeft className="w-5 h-5" />
          </Button>
          <h1 className="font-semibold flex-1">Channels</h1>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="w-4 h-4 mr-1" /> New
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create channel</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <Input placeholder="Channel name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
                <Input placeholder="Description (optional)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
                <Button className="w-full" onClick={handleCreate} disabled={!newName.trim() || createChannel.isPending}>
                  Create channel
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <div className="max-w-xl mx-auto px-3 py-4 space-y-6">
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Your channels</h2>
          {(myChannels.data ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground py-4">You haven't joined any channels yet.</p>
          )}
          <div className="space-y-1">
            {(myChannels.data ?? []).map((ch) => (
              <ChannelRow key={ch.id} channel={ch} onOpen={() => setOpenChannelId(ch.id)} onJoin={joinChannel.mutateAsync} />
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Discover</h2>
          {(discover.data ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground py-4">No channels to discover right now.</p>
          )}
          <div className="space-y-1">
            {(discover.data ?? []).map((ch) => (
              <ChannelRow key={ch.id} channel={ch} onOpen={() => setOpenChannelId(ch.id)} onJoin={joinChannel.mutateAsync} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

const ChannelRow: React.FC<{
  channel: BroadcastChannel;
  onOpen: () => void;
  onJoin: (id: string) => Promise<unknown>;
}> = ({ channel, onOpen, onJoin }) => (
  <div className="flex items-center gap-3 p-2 rounded-xl hover:bg-muted/50 transition-colors">
    <button onClick={onOpen} className="flex items-center gap-3 flex-1 min-w-0 text-left">
      <div className="relative shrink-0">
        <Avatar src={channel.avatar_url || undefined} alt={channel.name} size="sm" />
        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-primary flex items-center justify-center">
          <Megaphone className="w-3 h-3 text-primary-foreground" />
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{channel.name}</p>
        <p className="text-xs text-muted-foreground truncate">
          {channel.owner_username ? `@${channel.owner_username} · ` : ''}
          {channel.member_count} members
        </p>
      </div>
    </button>
    {channel.my_role ? (
      <Button size="sm" variant="secondary" onClick={onOpen}>Open</Button>
    ) : (
      <Button size="sm" variant="outline" onClick={() => onJoin(channel.id)}>Join</Button>
    )}
  </div>
);

export default BroadcastChannels;
