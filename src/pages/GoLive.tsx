import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Radio, CameraOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStartLive, useMyActiveLive } from '@/hooks/useLive';
import { useWebRTCHost } from '@/hooks/useWebRTC';

const GoLive: React.FC = () => {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const start = useStartLive();
  const { data: mine } = useMyActiveLive();
  // Use a preview instance (not tied to a live yet).
  const host = useWebRTCHost(undefined, false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [permError, setPermError] = useState<string | null>(null);

  useEffect(() => {
    host.start().catch((e) => setPermError(e?.message ?? 'Camera denied'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (videoRef.current && host.localStream) {
      videoRef.current.srcObject = host.localStream;
    }
  }, [host.localStream]);

  const onStart = async () => {
    if (mine) {
      navigate(`/live/${mine.id}`);
      return;
    }
    if (!host.localStream) {
      try {
        await host.start();
      } catch {
        return;
      }
    }
    let live;
    try {
      live = await start.mutateAsync(title.trim());
    } catch {
      // Error toast is surfaced by the mutation itself.
      return;
    }
    // Keep the media stream alive across navigation — LiveViewer will call getUserMedia again
    // and browsers will return the same permission grant without a re-prompt.
    host.stop();
    navigate(`/live/${live.id}`);
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <header className="flex items-center gap-3 px-4 h-14 border-b border-border">
        <button onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="font-semibold text-lg">Go Live</h1>
      </header>

      <div className="flex-1 flex flex-col items-center px-4 py-6 gap-6">
        <div className="relative w-full max-w-sm aspect-[9/16] rounded-2xl overflow-hidden bg-black">
          {host.localStream ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-white/70 gap-2">
              {permError ? (
                <>
                  <CameraOff className="w-8 h-8" />
                  <p className="text-sm px-6 text-center">{permError}</p>
                  <Button size="sm" variant="secondary" onClick={() => host.start().catch(() => {})}>
                    Try again
                  </Button>
                </>
              ) : (
                <>
                  <Radio className="w-8 h-8 animate-pulse" />
                  <p className="text-sm">Requesting camera…</p>
                </>
              )}
            </div>
          )}
          <div className="absolute top-3 left-3 bg-red-600 text-white text-xs font-bold px-2 py-1 rounded uppercase">
            Preview
          </div>
        </div>

        <div className="w-full max-w-sm space-y-3">
          <Input
            placeholder="Add a title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
          />
          <Button
            onClick={onStart}
            disabled={start.isPending || (!host.localStream && !mine)}
            className="w-full h-12 text-base font-semibold bg-gradient-to-r from-[#F05000] via-[#F02828] to-[#5000A0] hover:opacity-90 text-white"
          >
            {mine ? 'Resume your live' : start.isPending ? 'Starting…' : 'Go Live'}
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            Your camera & mic will broadcast to viewers via WebRTC. A replay is saved when you end.
          </p>
        </div>
      </div>
    </div>
  );
};

export default GoLive;
