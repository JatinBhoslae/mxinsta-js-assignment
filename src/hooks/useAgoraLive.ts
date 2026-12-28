import { useCallback, useEffect, useRef, useState } from "react";
import AgoraRTC, {
  type IAgoraRTCRemoteUser,
  type ILocalTrack,
} from "agora-rtc-sdk-ng";
import { api } from "@/integrations/api/client";

type LiveType = "stream" | "room";
type Token = {
  appId: string;
  channel: string;
  uid: string;
  token: string;
  role: "host" | "guest" | "audience";
  expiresIn: number;
};
type State = "idle" | "connecting" | "connected" | "disconnected" | "error";

async function getToken(liveId: string, type: LiveType): Promise<Token> {
  const {
    data: { session },
  } = await api.auth.getSession();
  if (!session?.access_token) throw new Error("Please log in again");
  const base = (
    import.meta.env.VITE_API_URL || "http://localhost:4000"
  ).replace(/\/$/, "");
  const res = await fetch(`${base}/agora/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ liveId, type }),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(data.error || `Agora token request failed (${res.status})`);
  return data as Token;
}

/** One Agora client per mounted live page. Keep native MediaStreams for the existing video and replay UI. */
export function useAgoraLive(
  liveId: string | undefined,
  enabled: boolean,
  isHost: boolean,
  type: LiveType = "stream",
  guestSpeaker = false,
  roomHostId?: string,
) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [guestAudio, setGuestAudio] = useState<
    { uid: string; track: MediaStreamTrack }[]
  >([]);
  const [connState, setConnState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);
  const toggleRef = useRef<(kind: "audio" | "video") => Promise<void>>(
    async () => {},
  );
  const toggleMic = useCallback(() => toggleRef.current("audio"), []);
  const toggleCamera = useCallback(() => toggleRef.current("video"), []);
  const stopRef = useRef<() => void>(() => {});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const stop = useCallback(() => stopRef.current(), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    setLocalStream(null);
    setRemoteStream(null);
    setGuestAudio([]);
    setMicEnabled(!guestSpeaker);
    setCameraEnabled(true);
    setMediaBusy(false);
    setControlError(null);
    setError(null);
    setConnState(enabled && liveId ? "connecting" : "idle");
    if (!enabled || !liveId) return;
    const id = liveId;
    let cancelled = false;
    let joined = false;
    let tracks: ILocalTrack[] = [];
    let mediaReady = false;
    let changingMedia = false;
    toggleRef.current = async (kind) => {
      if (cancelled || !mediaReady || changingMedia || (!isHost && !guestSpeaker)) return;
      if (guestSpeaker && kind !== "audio") return;
      const track = tracks.find((t) => t.trackMediaType === kind);
      if (!track && !guestSpeaker) return;
      changingMedia = true;
      setMediaBusy(true);
      setControlError(null);
      try {
        // Guest capture starts only after an explicit microphone opt-in.
        if (!track) {
          const mic = await AgoraRTC.createMicrophoneAudioTrack();
          if (cancelled) {
            mic.close();
            return;
          }
          tracks.push(mic);
          try {
            await client.publish(mic);
          } catch (e) {
            tracks = tracks.filter((t) => t !== mic);
            mic.close();
            throw e;
          }
          if (!cancelled) setMicEnabled(true);
          return;
        }
        const next = !track.enabled;
        // Disable capture as well as transmission; do not merely mute the preview.
        await track.setEnabled(next);

        if (!cancelled) {
          // Refresh the native media stream after a track is restarted.
          if (isHost) {
            const updatedStream = new MediaStream(
              tracks.map((t) => t.getMediaStreamTrack()),
            );
            setLocalStream(updatedStream);
          }

          if (kind === "audio") {
            setMicEnabled(track.enabled);
          } else {
            setCameraEnabled(track.enabled);
          }
        }
      } catch (e) {
        if (!cancelled)
          setControlError(e instanceof Error ? e.message : String(e));
      } finally {
        changingMedia = false;
        if (!cancelled) setMediaBusy(false);
      }
    };
    let closing: Promise<void> | undefined;
    const client = AgoraRTC.createClient({ mode: "live", codec: "vp8" });
    const remote = new Map<
      string,
      { audio?: MediaStreamTrack; video?: MediaStreamTrack }
    >();
    const previous = queue.current;
    const expectedRole = isHost ? "host" : guestSpeaker ? "guest" : "audience";
    const updateRemote = () => {
      if (cancelled) return;
      // Keep the host on the main stage and guest audio in separate players.
      const first = type === "room" && roomHostId
        ? remote.get(roomHostId)
        : remote.values().next().value;
      if (type === "room" && roomHostId) {
        setGuestAudio(
          Array.from(remote.entries()).flatMap(([uid, media]) =>
            uid !== roomHostId && media.audio ? [{ uid, track: media.audio }] : [],
          ),
        );
      }
      const media = first
        ? [first.video, first.audio].filter((t): t is MediaStreamTrack => !!t)
        : [];
      setRemoteStream((previousStream) => {
        const old = previousStream?.getTracks() ?? [];
        if (old.length === media.length && media.every((t) => old.includes(t))) {
          return previousStream;
        }
        return media.length ? new MediaStream(media) : null;
      });
    };
    const close = () => {
      if (closing) return closing;
      cancelled = true;
      client.removeAllListeners();
      for (const track of tracks) {
        track.stop();
        track.close();
      }
      tracks = [];
      closing = (async () => {
        // leave also handles a join that is in progress; the setup finally block
        // repeats leave if join completed after this cleanup began.
        if (joined || client.connectionState !== "DISCONNECTED") {
          try {
            await client.leave();
          } catch {
            /* already disconnected */
          }
        }
      })();
      return closing;
    };
    const fail = (e: unknown) => {
      if (cancelled) return;
      setError(e instanceof Error ? e.message : String(e));
      setConnState("error");
    };
    stopRef.current = () => {
      void close();
      setLocalStream(null);
      setRemoteStream(null);
      setGuestAudio([]);
      setConnState("idle");
    };

    const subscribe = async (
      user: IAgoraRTCRemoteUser,
      mediaType: "audio" | "video",
    ) => {
      if (cancelled || (isHost && type !== "room")) return;
      if (type === "room" && mediaType === "video" && String(user.uid) !== roomHostId) return;
      try {
        await client.subscribe(user, mediaType);
        if (cancelled) return;
        const key = String(user.uid);
        const media = remote.get(key) ?? {};
        if (mediaType === "video")
          media.video = user.videoTrack?.getMediaStreamTrack();
        else media.audio = user.audioTrack?.getMediaStreamTrack();
        remote.set(key, media);
        updateRemote();
      } catch (e) {
        fail(e);
      }
    };
    client.on("user-published", (user, mediaType) => {
      if (mediaType === "audio" || mediaType === "video")
        void subscribe(user, mediaType);
    });
    client.on("user-unpublished", (user, mediaType) => {
      const key = String(user.uid);
      const media = remote.get(key);
      if (media && (mediaType === "audio" || mediaType === "video")) {
        delete media[mediaType];
        if (!media.audio && !media.video) remote.delete(key);
        updateRemote();
      }
    });
    client.on("user-left", (user) => {
      remote.delete(String(user.uid));
      updateRemote();
    });
    client.on("connection-state-change", (state) => {
      if (cancelled) return;
      if (state === "RECONNECTING") setConnState("connecting");
      if (state === "CONNECTED") setConnState("connected");
      if (state === "DISCONNECTED") setConnState("disconnected");
    });
    client.on("token-privilege-will-expire", async () => {
      try {
        const next = await getToken(id, type);
        if (!cancelled) {
          if (next.role !== expectedRole) {
            fail(new Error("Live role changed. Reconnecting is required."));
            await close();
            return;
          }
          await client.renewToken(next.token);
        }
      } catch (e) {
        fail(e);
      }
    });
    client.on("token-privilege-did-expire", () => {
      fail(new Error("Live token expired. Retry to reconnect."));
      void close();
    });

    const setup = (async () => {
      try {
        await previous.catch(() => {});
        if (cancelled) return;
        const auth = await getToken(id, type);
        if (cancelled) return;
        if (auth.role !== expectedRole)
          throw new Error("Live role changed; retry to reconnect");
        await client.setClientRole(auth.role === "audience" ? "audience" : "host");
        if (cancelled) return;
        await client.join(auth.appId, auth.channel, auth.token, auth.uid);
        joined = true;
        if (cancelled) return;
        if (isHost) {
          const captured = await AgoraRTC.createMicrophoneAndCameraTracks(
            {},
            { encoderConfig: "720p_2" },
          );
          if (cancelled) {
            captured.forEach((t) => {
              t.stop();
              t.close();
            });
            return;
          }
          tracks = captured;
          await client.publish(captured);
          if (cancelled) return;
          mediaReady = true;
          setLocalStream(
            new MediaStream(captured.map((t) => t.getMediaStreamTrack())),
          );
        }
        if (!cancelled) {
          mediaReady = isHost || guestSpeaker;
          setConnState("connected");
        }
      } catch (e) {
        if (!cancelled) {
          fail(e);
          await close();
        }
      } finally {
        if (cancelled && joined) {
          try {
            await client.leave();
          } catch {
            /* already left */
          }
        }
      }
    })();
    queue.current = setup;
    return () => {
      const cleanup = close();
      queue.current = Promise.allSettled([setup, cleanup]).then(() => {});
      stopRef.current = () => {};
      toggleRef.current = async () => {};
    };
  }, [liveId, enabled, isHost, type, guestSpeaker, roomHostId, attempt]);

  return {
    localStream,
    remoteStream,
    guestAudio,
    connState,
    error,
    retry,
    stop,
    micEnabled,
    cameraEnabled,
    mediaBusy,
    controlError,
    toggleMic,
    toggleCamera,
  };
}

/** Native local preview only: no signaling or network broadcast before Go Live. */
export function useLivePreview() {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const pending = useRef<Promise<MediaStream> | null>(null);
  const generation = useRef(0);
  const stop = useCallback(() => {
    generation.current++;
    pending.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLocalStream(null);
  }, []);
  const start = useCallback(() => {
    if (stream.current) return Promise.resolve(stream.current);
    if (pending.current) return pending.current;
    const gen = generation.current;
    const task = navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" }, audio: true })
      .then((media) => {
        if (gen !== generation.current) {
          media.getTracks().forEach((t) => t.stop());
          throw new Error("Preview closed");
        }
        stream.current = media;
        setLocalStream(media);
        return media;
      })
      .finally(() => {
        if (pending.current === task) pending.current = null;
      });
    pending.current = task;
    return task;
  }, []);
  useEffect(() => () => stop(), [stop]);
  return { localStream, start, stop };
}
