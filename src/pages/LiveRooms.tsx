import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveRooms, useCreateLiveRoom } from '@/hooks/useLiveRooms';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Radio, Plus, Users, Mic, Clock } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { toast } from '@/hooks/use-toast';

const LiveRooms: React.FC = () => {
  const navigate = useNavigate();
  const { data: rooms = [], isLoading } = useLiveRooms();
  const createRoom = useCreateLiveRoom();
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');

  const handleCreate = async () => {
    if (!title.trim()) return;
    try {
      const room = await createRoom.mutateAsync(title);
      navigate(`/live-rooms/${room.id}`);
    } catch (e: any) {
      toast({ title: 'Could not create room', description: e?.message, variant: 'destructive' });
    }
  };

  const liveRooms = rooms.filter((r) => r.status === 'live');
  const scheduledRooms = rooms.filter((r) => r.status === 'scheduled');

  return (
    <div>
      <PageHeader
        title="Live Rooms"
        icon={<Radio className="w-5 h-5" />}
        action={
          <Button onClick={() => setShowCreate(!showCreate)} size="sm" variant="secondary">
            <Plus className="w-4 h-4 mr-1" />
            Start Room
          </Button>
        }
      />

      <div className="max-w-[935px] mx-auto p-4">
      {showCreate && (
        <div className="bg-card rounded-xl border border-border p-4 mb-6 space-y-3">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Room title..."
            autoFocus
          />
          <Button onClick={handleCreate} disabled={!title.trim() || createRoom.isPending} className="w-full">
            {createRoom.isPending ? 'Creating...' : 'Go Live'}
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : rooms.length > 0 ? (
        <div className="space-y-6">
          {liveRooms.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Live now</h2>
              {liveRooms.map(room => (
                <RoomCard key={room.id} room={room} onOpen={() => navigate(`/live-rooms/${room.id}`)} />
              ))}
            </div>
          )}
          {scheduledRooms.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Scheduled</h2>
              {scheduledRooms.map(room => (
                <RoomCard key={room.id} room={room} onOpen={() => navigate(`/live-rooms/${room.id}`)} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-16 text-muted-foreground">
          <Radio className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p className="font-semibold">No Live Rooms</p>
          <p className="text-sm">Start a room to go live with your followers.</p>
        </div>
      )}
      </div>
    </div>
  );
};

const RoomCard: React.FC<{
  room: { id: string; title: string | null; status: string; speaker_count?: number; listener_count?: number; host?: { username: string; display_name: string | null; avatar_url: string | null; is_verified?: boolean } | null };
  onOpen: () => void;
}> = ({ room, onOpen }) => {
  const isLive = room.status === 'live';
  return (
    <button
      onClick={onOpen}
      className="w-full bg-card rounded-xl border border-border p-4 flex items-center gap-4 hover:bg-secondary/50 transition-colors text-left"
    >
      <div className="relative">
        <Avatar src={room.host?.avatar_url || undefined} alt={room.host?.username || ''} size="md" />
        <div
          className={`absolute -bottom-1 -right-1 text-white text-[10px] px-1 rounded-full font-bold ${
            isLive ? 'bg-red-500' : 'bg-muted-foreground'
          }`}
        >
          {isLive ? 'LIVE' : 'SOON'}
        </div>
      </div>
      <div className="flex-1">
        <h3 className="font-semibold">{room.title || 'Live room'}</h3>
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <span>by {room.host?.username || 'unknown'}</span>
          {room.host?.is_verified && <VerifiedBadge className="w-3 h-3" />}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
          {isLive ? (
            <>
              <span className="flex items-center gap-1">
                <Mic className="w-3 h-3" />
                {room.speaker_count ?? 0} speaking
              </span>
              <span className="flex items-center gap-1">
                <Users className="w-3 h-3" />
                {room.listener_count ?? 0} listening
              </span>
            </>
          ) : (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Scheduled room
            </span>
          )}
        </div>
      </div>
    </button>
  );
};

export default LiveRooms;