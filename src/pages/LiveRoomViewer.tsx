import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mic, MicOff, Hand, Users, Radio, VideoOff, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import {
  useLiveRoom,
  useRoomGuests,
  useRaiseHand,
  useRespondGuest,
  useEndLiveRoom,
  type LiveRoomGuest,
} from '@/hooks/useLiveRooms';
import { useAgoraLive } from '@/hooks/useAgoraLive';
import { useLivePlayback } from '@/hooks/useLivePlayback';
import { useLivePresence } from '@/hooks/useLive';
import { LiveMediaControls } from '@/components/live/LiveMediaControls';
import { GuestAudio, LiveRoomChat } from '@/components/live/LiveRoomExtras';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

/**
 * Dedicated viewer for `live_rooms` (route /live-rooms/:id).
 *
 * Rooms are a separate data model from live_streams — they must NOT be opened
 * in LiveViewer (which queries live_streams and would 404). Up to 4
 * participants (host + 3 accepted guests) share the screen via the same
 * Agora transport for host video; guests join through the hand-raise queue
 * (/data/live-rooms/:id/invite-guest + /respond). Guest-queue changes are
 * pushed over the `live-room-<id>` broadcast channel (guest-joined /
 * guest-removed), matching the server's documented fanout pattern.
 */
const LiveRoomViewer: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: room, isLoading } = useLiveRoom(id);

  const isHost = !!user && !!room && user.id === room.host_id;
  const isLive = room?.status === 'live';
  const isScheduled = room?.status === 'scheduled';

  const guests = useRoomGuests(id);
  const raiseHand = useRaiseHand();
  const respond = useRespondGuest();
  const endRoom = useEndLiveRoom();

  const acceptedGuests = (guests.data ?? []).filter((g) => g.state === 'accepted');
  const pendingGuests = (guests.data ?? []).filter((g) => g.state === 'pending');
  const iAmAcceptedGuest = !!user && acceptedGuests.some((g) => g.user_id === user.id);
  const iAmPending = !!user && pendingGuests.some((g) => g.user_id === user.id);

  const rtc = useAgoraLive(id, !!user && !!isLive && (isHost || guests.isSuccess), isHost, 'room', !isHost && iAmAcceptedGuest, room?.host_id);
  const playback = useLivePlayback(isHost ? rtc.localStream : rtc.remoteStream, !!isLive, isHost);
  const { videoRef, audioBlocked } = playback;
  const hostHasVideo = !!rtc.remoteStream?.getVideoTracks().length;
  const [hostVideoSeen, setHostVideoSeen] = useState(false);
  useEffect(() => { setHostVideoSeen(false); }, [id]);
  useEffect(() => { if (hostHasVideo) setHostVideoSeen(true); }, [id, hostHasVideo]);
  const guestAudio = rtc.guestAudio.filter(a => acceptedGuests.some(g => g.user_id === a.uid));
  const listenerCount = useLivePresence(isLive && id && user ? `room-${id}` : undefined, room?.host_id);

  // Guest-queue fanout: the host broadcasts guest-joined/guest-removed on
  // live-room-<id>; everyone refreshes the (already polled) guest list.
  useEffect(() => {
    if (!id) return;
    const channel = api.channel(`live-room-${id}`);
    channel
      .on('broadcast', { event: 'guest-joined' }, () => guests.refetch())
      .on('broadcast', { event: 'guest-removed' }, () => guests.refetch())
      .on('broadcast', { event: 'room-ended' }, () => navigate('/live-rooms', { replace: true }))
      .subscribe();
    return () => { api.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const broadcastGuest = (event: string, payload: Record<string, unknown>) => {
    if (!id) return;
    const channel = api.channel(`live-room-${id}`);
    channel.subscribe(() => {
      channel.send({ type: 'broadcast', event, payload });
      // Give the relay a beat to fan out before dropping the socket.
      setTimeout(() => api.removeChannel(channel), 250);
    });
  };

  const handleRaiseHand = () => {
    if (!id) return;
    raiseHand.mutate(id, {
      onSuccess: () => toast({ title: 'Hand raised', description: 'The host will see your request.' }),
      onError: (e: Error) => toast({ title: 'Could not raise hand', description: e?.message, variant: 'destructive' }),
    });
  };

  const handleRespond = (g: LiveRoomGuest, action: 'accept' | 'decline' | 'leave' | 'remove') => {
    if (!id) return;
    respond.mutate(
      { roomId: id, guestId: g.user_id, action },
      {
        onSuccess: () => {
          if (action === 'leave' && g.user_id === user?.id) rtc.stop();
          void guests.refetch();
          broadcastGuest(action === 'accept' ? 'guest-joined' : 'guest-removed', { user_id: g.user_id });
        },
        onError: (e: Error) => toast({ title: 'Action failed', description: e?.message, variant: 'destructive' }),
      },
    );
  };

  const handleEndRoom = () => {
    if (!id) return;
    endRoom.mutate(id, {
      onSuccess: () => { broadcastGuest('room-ended', { by: user?.id }); rtc.stop(); navigate('/live-rooms', { replace: true }); },
      onError: (e: Error) => toast({ title: 'Could not end room', description: e?.message, variant: 'destructive' }),
    });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white/70" />
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-black text-white/80">
        <VideoOff className="w-10 h-10" />
        <p className="text-sm">Room not found</p>
        <Button variant="ghost" className="text-white hover:bg-white/10" onClick={() => navigate('/live-rooms')}>
          Back to Live Rooms
        </Button>
      </div>
    );
  }

  const participants = [
    {
      user_id: room.host_id,
      username: room.host?.username ?? 'host',
      display_name: room.host?.display_name ?? null,
      avatar_url: room.host?.avatar_url ?? null,
      is_verified: room.host?.is_verified ?? false,
      isHost: true,
    },
    ...acceptedGuests.map((g) => ({ ...g, isHost: false })),
  ];

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0]">
        <button onClick={() => navigate('/live-rooms')} className="btn-press p-1 -ml-1" aria-label="Back">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold truncate leading-tight">{room.title || 'Live room'}</h1>
          <p className="text-xs text-white/80 truncate">
            {isLive ? 'Live now' : isScheduled ? 'Scheduled' : 'Ended'} · by {room.host?.username ?? 'unknown'}
          </p>
        </div>
        {isLive && (
          <span className="flex items-center gap-1 bg-white/15 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide">
            <Radio className="w-3.5 h-3.5 animate-pulse" /> Live
          </span>
        )}
        {isHost && isLive && (
          <Button
            size="sm"
            variant="secondary"
            className="h-8 text-xs font-semibold"
            onClick={handleEndRoom}
            disabled={endRoom.isPending}
          >
            End room
          </Button>
        )}
      </div>

      {/* Stage: host video (or placeholders), guest tiles below */}
      <div className="flex-1 relative bg-black">
        {isLive ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isHost || playback.soundMuted}
            className={cn("absolute inset-0 w-full h-full object-contain", (isHost ? !rtc.cameraEnabled : !hostHasVideo) && "opacity-0")}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#5000A0] via-black to-[#F05000]">
            {isScheduled ? (
              <>
                <Radio className="w-10 h-10" />
                <p className="text-sm font-semibold">This room hasn't started yet</p>
                {room.scheduled_live_at && (
                  <p className="text-xs text-white/70">
                    Scheduled for {new Date(room.scheduled_live_at).toLocaleString()}
                  </p>
                )}
              </>
            ) : (
              <>
                <VideoOff className="w-10 h-10" />
                <p className="text-sm">This room has ended</p>
              </>
            )}
          </div>
        )}

        {isLive && isHost && !rtc.cameraEnabled && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70 pointer-events-none">
            <VideoOff className="w-10 h-10" /><p className="text-sm">Camera is off</p>
          </div>
        )}
        {isLive && !isHost && !hostHasVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70 pointer-events-none px-6 text-center" role="status">
            {rtc.connState === 'connected' && (hostVideoSeen || !!rtc.remoteStream?.getAudioTracks().length) ? <>
              <VideoOff className="w-10 h-10" /><p className="text-sm font-semibold">Host camera is off or unavailable</p>
              <p className="text-xs">You can still listen when the host microphone is on.</p>
            </> : <>
              <Radio className="w-9 h-9 animate-pulse" /><p className="text-sm">{rtc.connState === 'connected' ? 'Waiting for host video…' : 'Connecting to live room…'}</p>
            </>}
          </div>
        )}
        {/* Participants row */}
        {isLive && (
          <div className="absolute top-3 left-3 right-3 flex items-center gap-2 flex-wrap">
            {participants.map((p) => (
              <div
                key={p.user_id}
                className="flex items-center gap-1.5 bg-black/50 backdrop-blur rounded-full pl-1 pr-2.5 py-1"
              >
                <Avatar src={p.avatar_url || undefined} alt={p.username} size="xs" />
                <span className="text-xs font-medium max-w-[90px] truncate">@{p.username}</span>
                {!!p.is_verified && <VerifiedBadge className="w-3 h-3" />}
                {p.isHost && (
                  <span className="bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white text-[9px] font-bold px-1.5 py-px rounded uppercase">
                    Host
                  </span>
                )}
              </div>
            ))}
            <div className="flex items-center gap-1 bg-black/50 backdrop-blur rounded-full px-2.5 py-1 text-xs text-white/80">
              <Users className="w-3.5 h-3.5" />
              {listenerCount} listening
            </div>
          </div>
        )}
      </div>

      {/* Controls / hand-raise queue */}
      <div className="border-t border-white/10 bg-black px-4 py-3 space-y-3">
        {isLive && <LiveMediaControls isHost={isHost} rtc={rtc} playback={playback} />}
        {isLive && guestAudio.map(a => <GuestAudio key={a.uid} track={a.track} muted={!isHost && playback.soundMuted} username={acceptedGuests.find(g => g.user_id === a.uid)?.username ?? 'guest'} />)}
        {isLive && !isHost && iAmAcceptedGuest && (
          <div className="flex flex-wrap justify-center items-center gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={rtc.connState !== 'connected' || rtc.mediaBusy} onClick={() => void rtc.toggleMic()} aria-pressed={rtc.micEnabled}>
              {rtc.micEnabled ? <Mic className="w-4 h-4 mr-1" /> : <MicOff className="w-4 h-4 mr-1" />}
              {rtc.micEnabled ? 'Mute mic' : 'Enable / unmute mic'}
            </Button>
            <span className="text-xs text-white/60">Guest speaker · audio only</span>
          </div>
        )}
        {isHost && isLive && acceptedGuests.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {acceptedGuests.map(g => <Button key={g.id} size="sm" variant="secondary" disabled={respond.isPending} onClick={() => handleRespond(g, 'remove')}>Remove @{g.username} from seat</Button>)}
          </div>
        )}
        {isLive && id && user && <LiveRoomChat roomId={id} />}
        {/* Host: pending hand-raises */}
        {isHost && isLive && pendingGuests.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Hand raises</p>
            {pendingGuests.map((g) => (
              <div key={g.id} className="flex items-center gap-2 bg-white/5 rounded-lg px-3 py-2">
                <Avatar src={g.avatar_url || undefined} alt={g.username} size="xs" />
                <span className="text-sm flex-1 truncate">@{g.username}</span>
                <Button
                  size="sm"
                  className="h-7 w-7 p-0 bg-gradient-to-br from-[#F05000] to-[#F00050] hover:opacity-90 text-white"
                  onClick={() => handleRespond(g, 'accept')}
                  disabled={respond.isPending}
                  aria-label={`Accept ${g.username}`}
                >
                  <Check className="w-4 h-4" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 w-7 p-0"
                  onClick={() => handleRespond(g, 'decline')}
                  disabled={respond.isPending}
                  aria-label={`Decline ${g.username}`}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-center gap-4">
          {!isHost && isLive && !iAmAcceptedGuest && (
            <Button
              onClick={handleRaiseHand}
              disabled={raiseHand.isPending || iAmPending}
              className="h-11 px-5 font-semibold bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] hover:opacity-90 text-white"
            >
              <Hand className="w-4 h-4 mr-2" />
              {iAmPending ? 'Request pending…' : 'Raise hand'}
            </Button>
          )}
          {iAmAcceptedGuest && isLive && (
            <Button
              variant="secondary"
              className="h-11 px-5 font-semibold"
              onClick={() => {
                const me = acceptedGuests.find((g) => g.user_id === user?.id);
                if (me) handleRespond(me, 'leave');
              }}
              disabled={respond.isPending}
            >
              <MicOff className="w-4 h-4 mr-2" />
              Leave seat
            </Button>
          )}
          {isHost && isLive && (
            <div className="flex items-center gap-2 text-xs text-white/60">
              <Mic className="w-4 h-4" />
              You're hosting — {acceptedGuests.length}/3 guest seats used
            </div>
          )}
          {!isHost && !isLive && (
            <p className="text-xs text-white/60">
              {isScheduled ? 'The room opens when the host goes live.' : 'This room is no longer live.'}
            </p>
          )}
        </div>

        {isLive && (rtc.error || rtc.connState !== 'connected' || (!isHost && !rtc.remoteStream) || audioBlocked) && (
          <div className="text-center space-y-2 text-xs text-white/80">
            <p>{rtc.error || (audioBlocked ? 'Tap to play audio and video' : rtc.connState === 'disconnected' ? 'Disconnected' : 'Waiting for broadcast…')}</p>
            {(rtc.error || rtc.connState === 'disconnected') && <Button size="sm" onClick={rtc.retry}>Retry connection</Button>}
            {audioBlocked && <Button size="sm" onClick={() => void playback.play()}>Play stream</Button>}
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveRoomViewer;