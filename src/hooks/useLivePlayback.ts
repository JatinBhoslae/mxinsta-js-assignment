import { useCallback, useEffect, useRef, useState } from 'react';

/** Keep native video playback resilient to autoplay policy and tab visibility. */
export function useLivePlayback(stream: MediaStream | null, active: boolean, isHost: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [soundMuted, setSoundMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const mutedRef = useRef(false);
  const generation = useRef(0);
  const tryPlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video?.srcObject || !active) return;
    const gen = ++generation.current;
    const current = () => generation.current === gen && videoRef.current === video;
    video.muted = isHost || mutedRef.current;
    try {
      await video.play();
      if (current()) setAudioBlocked(false);
    } catch {
      if (!current()) return;
      if (!isHost && !video.muted) {
        // Audible autoplay may be denied; preserve the picture by starting silently.
        video.muted = true;
        mutedRef.current = true;
        setSoundMuted(true);
        try {
          await video.play();
          if (current()) setAudioBlocked(false);
          return;
        } catch { /* show explicit playback control below */ }
      }
      if (current()) setAudioBlocked(true);
    }
  }, [active, isHost]);

  useEffect(() => {
    const video = videoRef.current;
    if (!active || !video) return;
    generation.current++;
    video.srcObject = stream;
    setAudioBlocked(false);
    if (stream) void tryPlay();
    const resume = () => {
      if (!document.hidden && video.paused && video.srcObject) void tryPlay();
    };
    document.addEventListener('visibilitychange', resume);
    video.addEventListener('loadedmetadata', resume);
    return () => {
      generation.current++;
      document.removeEventListener('visibilitychange', resume);
      video.removeEventListener('loadedmetadata', resume);
    };
  }, [stream, active, tryPlay]);

  const toggleSound = useCallback(() => {
    if (isHost || !videoRef.current) return;
    mutedRef.current = !mutedRef.current;
    setSoundMuted(mutedRef.current);
    videoRef.current.muted = mutedRef.current;
    // Called from a user gesture: unmuting is permitted by normal browser policies.
    void tryPlay();
  }, [isHost, tryPlay]);
  return { videoRef, soundMuted, audioBlocked, toggleSound, play: tryPlay };
}
