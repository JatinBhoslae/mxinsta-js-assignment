import { Mic, MicOff, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { useAgoraLive } from '@/hooks/useAgoraLive';
import type { useLivePlayback } from '@/hooks/useLivePlayback';

type Props = { isHost: boolean; rtc: ReturnType<typeof useAgoraLive>; playback: ReturnType<typeof useLivePlayback> };
export function LiveMediaControls({ isHost, rtc, playback }: Props) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-center justify-center flex-wrap gap-2">
        {isHost ? <>
          <Button type="button" size="sm" variant="secondary" disabled={!rtc.localStream || rtc.mediaBusy}
            onClick={() => void rtc.toggleMic()} aria-pressed={!rtc.micEnabled}>
            {rtc.micEnabled ? <Mic className="w-4 h-4 mr-1" /> : <MicOff className="w-4 h-4 mr-1" />}
            {rtc.micEnabled ? 'Mute mic' : 'Unmute mic'}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={!rtc.localStream || rtc.mediaBusy}
            onClick={() => void rtc.toggleCamera()} aria-pressed={!rtc.cameraEnabled}>
            {rtc.cameraEnabled ? <Video className="w-4 h-4 mr-1" /> : <VideoOff className="w-4 h-4 mr-1" />}
            {rtc.cameraEnabled ? 'Camera off' : 'Camera on'}
          </Button>
        </> : (
          <Button type="button" size="sm" variant="secondary" onClick={playback.toggleSound} aria-pressed={playback.soundMuted}>
            {playback.soundMuted ? <VolumeX className="w-4 h-4 mr-1" /> : <Volume2 className="w-4 h-4 mr-1" />}
            {playback.soundMuted ? 'Unmute sound' : 'Mute sound'}
          </Button>
        )}
      </div>
      {rtc.controlError && <p role="alert" className="text-xs text-red-400">{rtc.controlError}</p>}
    </div>
  );
}
