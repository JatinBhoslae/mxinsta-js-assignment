import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { useActiveLives } from '@/hooks/useLive';
import { useLiveRooms } from '@/hooks/useLiveRooms';
import { Avatar } from '@/components/ui/UserAvatar';

/**
 * "Live now" rail for the feed (defect #5 — discoverability).
 *
 * Shows one gradient-ringed avatar per active live stream / live room and a
 * trailing "Live rooms" tile. Hidden entirely when nothing is live, so the
 * feed stays clean. Brand gradient: #F05000 → #F02828 → #F00050 → #5000A0
 * (story-ring-gradient), matching the existing story-ring pattern.
 */
export const LiveNowRail: React.FC = () => {
  const navigate = useNavigate();
  const { data: lives = [] } = useActiveLives();
  const { data: rooms = [] } = useLiveRooms();

  const liveRooms = rooms.filter((r) => r.status === 'live');
  if (lives.length === 0 && liveRooms.length === 0) return null;

  return (
    <div className="px-4 pt-3">
      <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
        {/* Active live streams */}
        {lives.map((live) => (
          <button
            key={`stream-${live.id}`}
            onClick={() => navigate(`/live/${live.id}`)}
            className="flex flex-col items-center gap-1 min-w-[72px] active:scale-95 hover:scale-105 transition-transform duration-150"
          >
            <div className="story-ring-gradient rounded-full">
              <div className="bg-background rounded-full p-[2.5px]">
                <Avatar
                  src={live.profile?.avatar_url || undefined}
                  alt={live.profile?.username ?? 'live'}
                  size="md"
                />
              </div>
            </div>
            <span className="text-xs text-foreground truncate w-[72px] text-center font-medium">
              {live.profile?.username ?? 'live'}
            </span>
            <span className="bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white text-[9px] font-bold px-1.5 py-px rounded uppercase tracking-wide -mt-1">
              Live
            </span>
          </button>
        ))}

        {/* Live rooms */}
        {liveRooms.map((room) => (
          <button
            key={`room-${room.id}`}
            onClick={() => navigate(`/live-rooms/${room.id}`)}
            className="flex flex-col items-center gap-1 min-w-[72px] active:scale-95 hover:scale-105 transition-transform duration-150"
          >
            <div className="story-ring-gradient rounded-full">
              <div className="bg-background rounded-full p-[2.5px]">
                <Avatar
                  src={room.host?.avatar_url || undefined}
                  alt={room.host?.username ?? 'room'}
                  size="md"
                />
              </div>
            </div>
            <span className="text-xs text-foreground truncate w-[72px] text-center font-medium">
              {room.host?.username ?? 'room'}
            </span>
            <span className="flex items-center gap-0.5 bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white text-[9px] font-bold px-1.5 py-px rounded uppercase tracking-wide -mt-1">
              <Radio className="w-2.5 h-2.5" /> Room
            </span>
          </button>
        ))}

        {/* Discover more */}
        <button
          onClick={() => navigate('/live-rooms')}
          className="flex flex-col items-center gap-1 min-w-[72px] active:scale-95 hover:scale-105 transition-transform duration-150"
        >
          <div className="w-14 h-14 rounded-full border border-border flex items-center justify-center bg-card">
            <Radio className="w-6 h-6 text-foreground" />
          </div>
          <span className="text-xs text-muted-foreground truncate w-[72px] text-center">
            Live rooms
          </span>
        </button>
      </div>
    </div>
  );
};