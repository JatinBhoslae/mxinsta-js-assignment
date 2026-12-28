import { useEffect, useRef, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

// Simple one-to-many WebRTC via MXInsta Realtime broadcast for signaling.
// The host creates a peer connection per viewer. Works for small audiences
// (≈ a few dozen). For large scale a real SFU/media server would be needed.
//
// Signaling handshake (defect #2): a viewer that subscribes before the host
// has subscribed would have its one-shot 'join' lost (broadcasts are not
// queued by the relay). To close that race:
//   - the host announces 'host-ready' on every subscribe (and periodically
//     while live, so late subscribers always get one);
//   - viewers (re)send 'join' on 'host-ready' AND retry with backoff until an
//     'offer' addressed to them arrives.
// The message protocol is unchanged, so older builds interoperate.

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

type SignalMsg =
  | { type: 'join'; viewerId: string }
  | { type: 'leave'; viewerId: string }
  | { type: 'offer'; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; to: string; from: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; to: string; from: string; candidate: RTCIceCandidateInit }
  | { type: 'host-ready' };

function randId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// ---------------- HOST ----------------

export function useWebRTCHost(liveId: string | undefined, enabled: boolean) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const channelRef = useRef<ReturnType<typeof api.channel> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const start = async () => {
    if (streamRef.current) return streamRef.current;
    setStarting(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = stream;
      setLocalStream(stream);
      return stream;
    } catch (e: any) {
      setError(e?.message ?? 'Camera/mic permission denied');
      throw e;
    } finally {
      setStarting(false);
    }
  };

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLocalStream(null);
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
  };

  useEffect(() => {
    if (!enabled || !liveId || !localStream) return;

    const channel = api.channel(`live-signal-${liveId}`, {
      config: { broadcast: { self: false, ack: false } },
    });
    channelRef.current = channel;

    const createPeerForViewer = async (viewerId: string) => {
      const existing = peersRef.current.get(viewerId);
      if (existing) {
        existing.close();
        peersRef.current.delete(viewerId);
      }
      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(viewerId, pc);

      localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          channel.send({
            type: 'broadcast',
            event: 'signal',
            payload: { type: 'ice', to: viewerId, from: 'host', candidate: ev.candidate.toJSON() } satisfies SignalMsg,
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
          pc.close();
          peersRef.current.delete(viewerId);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      channel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { type: 'offer', to: viewerId, sdp: offer } satisfies SignalMsg,
      });
    };

    channel
      .on('broadcast', { event: 'signal' }, async ({ payload }) => {
        const msg = payload as SignalMsg;
        if (msg.type === 'join') {
          await createPeerForViewer(msg.viewerId);
        } else if (msg.type === 'leave') {
          const pc = peersRef.current.get(msg.viewerId);
          pc?.close();
          peersRef.current.delete(msg.viewerId);
        } else if (msg.type === 'answer' && msg.to === 'host') {
          const pc = peersRef.current.get(msg.from);
          if (pc && pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(msg.sdp);
          }
        } else if (msg.type === 'ice' && msg.to === 'host') {
          const pc = peersRef.current.get(msg.from);
          try {
            await pc?.addIceCandidate(msg.candidate);
          } catch {
            /* ignore */
          }
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          channel.send({ type: 'broadcast', event: 'signal', payload: { type: 'host-ready' } satisfies SignalMsg });
        }
      });

    // Re-announce periodically: a viewer that subscribed before us (or whose
    // join was lost) picks up on the next announcement instead of staying
    // black forever. Broadcasts are fire-and-forget, so this is cheap.
    const readyTimer = setInterval(() => {
      channel.send({ type: 'broadcast', event: 'signal', payload: { type: 'host-ready' } satisfies SignalMsg });
    }, 4000);

    return () => {
      clearInterval(readyTimer);
      api.removeChannel(channel);
      channelRef.current = null;
    };
  }, [enabled, liveId, localStream]);

  useEffect(() => () => stop(), []);

  return { localStream, start, stop, error, starting };
}

// ---------------- VIEWER ----------------

export function useWebRTCViewer(liveId: string | undefined, enabled: boolean) {
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connState, setConnState] = useState<RTCPeerConnectionState | 'idle'>('idle');
  const viewerIdRef = useRef<string>(randId());
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<ReturnType<typeof api.channel> | null>(null);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);

  useEffect(() => {
    if (!enabled || !liveId) return;
    const viewerId = viewerIdRef.current;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;
    const stream = new MediaStream();
    setRemoteStream(stream);

    pc.ontrack = (ev) => {
      ev.streams[0]?.getTracks().forEach((t) => stream.addTrack(t));
      // force update since MediaStream is mutable
      setRemoteStream(new MediaStream(stream.getTracks()));
    };
    pc.onconnectionstatechange = () => setConnState(pc.connectionState);

    const channel = api.channel(`live-signal-${liveId}`, {
      config: { broadcast: { self: false, ack: false } },
    });
    channelRef.current = channel;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        channel.send({
          type: 'broadcast',
          event: 'signal',
          payload: { type: 'ice', to: 'host', from: viewerId, candidate: ev.candidate.toJSON() } satisfies SignalMsg,
        });
      }
    };

    const requestOffer = () => {
      channel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { type: 'join', viewerId } satisfies SignalMsg,
      });
    };

    // Retry 'join' with backoff until an offer addressed to us arrives. The
    // host may not have subscribed yet (or its first 'host-ready' was missed),
    // and the relay does not queue broadcasts — without this retry a join sent
    // too early is lost and the viewer stays on "Connecting to broadcast…".
    let offerReceived = false;
    let joinAttempts = 0;
    let joinTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleJoinRetry = () => {
      if (offerReceived || joinTimer) return;
      // 1s, 2s, 3s … capped at 5s — fast enough to feel instant once the host
      // shows up, gentle enough to stay cheap while nobody is streaming.
      const delay = Math.min(1000 + joinAttempts * 1000, 5000);
      joinAttempts += 1;
      joinTimer = setTimeout(() => {
        joinTimer = null;
        if (!offerReceived) requestOffer();
        scheduleJoinRetry();
      }, delay);
    };

    channel
      .on('broadcast', { event: 'signal' }, async ({ payload }) => {
        const msg = payload as SignalMsg;
        if (msg.type === 'host-ready') {
          requestOffer();
        } else if (msg.type === 'offer' && msg.to === viewerId) {
          offerReceived = true;
          if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
          await pc.setRemoteDescription(msg.sdp);
          for (const c of pendingCandidates.current) {
            try { await pc.addIceCandidate(c); } catch { /* ignore */ }
          }
          pendingCandidates.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          channel.send({
            type: 'broadcast',
            event: 'signal',
            payload: { type: 'answer', to: 'host', from: viewerId, sdp: answer } satisfies SignalMsg,
          });
        } else if (msg.type === 'ice' && msg.to === viewerId) {
          if (pc.remoteDescription) {
            try { await pc.addIceCandidate(msg.candidate); } catch { /* ignore */ }
          } else {
            pendingCandidates.current.push(msg.candidate);
          }
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          // Try to join immediately in case host is already broadcasting.
          requestOffer();
          // …and keep retrying until an offer arrives (host may join later).
          scheduleJoinRetry();
        }
      });

    return () => {
      if (joinTimer) clearTimeout(joinTimer);
      try {
        channel.send({
          type: 'broadcast',
          event: 'signal',
          payload: { type: 'leave', viewerId } satisfies SignalMsg,
        });
      } catch { /* ignore */ }
      api.removeChannel(channel);
      pc.close();
      pcRef.current = null;
      channelRef.current = null;
    };
  }, [enabled, liveId]);

  return { remoteStream, connState };
}

// ---------------- 1:1 DM VIDEO CALLS ----------------

interface UseWebRTCOptions {
  conversationId: string;
  otherUserId: string;
}

export const useWebRTC = ({ conversationId, otherUserId }: UseWebRTCOptions) => {
  const { user } = useAuth();
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const channelRef = useRef<ReturnType<typeof api.channel> | null>(null);
  const [localVideoRef, setLocalVideoRef] = useState<HTMLVideoElement | null>(null);
  const [remoteVideoRef, setRemoteVideoRef] = useState<HTMLVideoElement | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [isInCall, setIsInCall] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setupPeerConnection = () => {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.ontrack = (event) => {
      if (remoteVideoRef) {
        remoteVideoRef.srcObject = event.streams[0];
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'ice-candidate',
          payload: { candidate: event.candidate, from: user?.id },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setIsInCall(true);
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        endCall();
      }
    };

    return pc;
  };

  const startCall = async (withVideo = true) => {
    if (!user?.id) return;
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo,
      });
      localStream.current = stream;

      if (localVideoRef) {
        localVideoRef.srcObject = stream;
      }

      const pc = setupPeerConnection();
      peerConnection.current = pc;

      stream.getTracks().forEach(track => {
        pc.addTrack(track, stream);
      });

      const channel = api.channel(`webrtc-${conversationId}`);
      channelRef.current = channel;

      channel.on('broadcast', { event: 'answer' }, (payload: any) => {
        if (payload.payload?.from === otherUserId && payload.payload?.answer) {
          pc.setRemoteDescription(new RTCSessionDescription(payload.payload.answer));
        }
      });

      channel.on('broadcast', { event: 'ice-candidate' }, (payload: any) => {
        if (payload.payload?.from === otherUserId && payload.payload?.candidate) {
          pc.addIceCandidate(new RTCIceCandidate(payload.payload.candidate));
        }
      });

      channel.on('broadcast', { event: 'call-end' }, (payload: any) => {
        if (payload.payload?.from === otherUserId) {
          endCall();
        }
      });

      channel.subscribe();

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      channel.send({
        type: 'broadcast',
        event: 'call-offer',
        payload: { offer, from: user.id, withVideo },
      });

      setIsCalling(true);
    } catch (e: any) {
      setError(e.message || 'Failed to start call');
      console.error('WebRTC error:', e);
    }
  };

  const listenForCalls = () => {
    if (!user?.id) return;

    const channel = api.channel(`webrtc-${conversationId}`);
    channelRef.current = channel;

    channel.on('broadcast', { event: 'call-offer' }, async (payload: any) => {
      if (payload.payload?.from !== otherUserId) return;

      const { offer, withVideo } = payload.payload;
      setIsCalling(true);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: withVideo,
        });
        localStream.current = stream;

        if (localVideoRef) {
          localVideoRef.srcObject = stream;
        }

        const pc = setupPeerConnection();
        peerConnection.current = pc;

        stream.getTracks().forEach(track => {
          pc.addTrack(track, stream);
        });

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        channel.send({
          type: 'broadcast',
          event: 'answer',
          payload: { answer, from: user.id },
        });
      } catch (e: any) {
        setError(e.message);
      }
    });

    channel.subscribe();

    return () => {
      api.removeChannel(channel);
    };
  };

  const endCall = () => {
    if (localStream.current) {
      localStream.current.getTracks().forEach(track => track.stop());
      localStream.current = null;
    }
    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null;
    }
    if (channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'call-end',
        payload: { from: user?.id },
      });
      api.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    setIsCalling(false);
    setIsInCall(false);
  };

  const toggleMute = () => {
    if (localStream.current) {
      const audioTrack = localStream.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  return {
    startCall,
    endCall,
    toggleMute,
    toggleVideo,
    listenForCalls,
    isCalling,
    isInCall,
    isMuted,
    isVideoOff,
    error,
    setLocalVideoRef,
    setRemoteVideoRef,
  };
};
