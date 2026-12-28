import React, { useEffect } from 'react';
import { useWebRTC } from '@/hooks/useWebRTC';
import { Phone, Video, Mic, MicOff, VideoOff, PhoneOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface VideoCallProps {
  conversationId: string;
  otherUserId: string;
  otherUsername: string;
  otherAvatar: string | null;
  onClose: () => void;
}

export const VideoCall: React.FC<VideoCallProps> = ({
  conversationId,
  otherUserId,
  otherUsername,
  otherAvatar,
  onClose,
}) => {
  const {
    startCall,
    endCall,
    toggleMute,
    toggleVideo,
    listenForCalls,
    isCalling,
    isInCall,
    isMuted,
    isVideoOff,
    setLocalVideoRef,
    setRemoteVideoRef,
  } = useWebRTC({ conversationId, otherUserId });

  useEffect(() => {
    const cleanup = listenForCalls();
    return () => {
      cleanup?.();
      endCall();
    };
  }, []);

  const handleEndCall = () => {
    endCall();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col items-center justify-center">
      {/* Remote video (full screen) */}
      <video
        ref={setRemoteVideoRef}
        autoPlay
        playsInline
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Local video (picture-in-picture) */}
      <video
        ref={setLocalVideoRef}
        autoPlay
        playsInline
        muted
        className="absolute top-4 right-4 w-32 h-48 rounded-2xl object-cover border-2 border-white/20 z-10"
      />

      {/* Calling state */}
      {isCalling && !isInCall && (
        <div className="text-center z-10">
          <img
            src={otherAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${otherUsername}`}
            alt={otherUsername}
            className="w-32 h-32 rounded-full mx-auto mb-4 object-cover"
          />
          <p className="text-white text-xl font-semibold mb-2">{otherUsername}</p>
          <p className="text-white/60 text-sm">Calling...</p>
        </div>
      )}

      {/* Controls */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-4 z-10">
        <button
          onClick={toggleMute}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
            isMuted ? 'bg-white text-black' : 'bg-white/20 text-white'
          }`}
        >
          {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button
          onClick={toggleVideo}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
            isVideoOff ? 'bg-white text-black' : 'bg-white/20 text-white'
          }`}
        >
          {isVideoOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>

        <button
          onClick={handleEndCall}
          className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center text-white"
        >
          <PhoneOff className="w-7 h-7" />
        </button>
      </div>

      {/* Start call buttons (when not in a call) */}
      {!isCalling && !isInCall && (
        <div className="text-center z-10">
          <img
            src={otherAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${otherUsername}`}
            alt={otherUsername}
            className="w-32 h-32 rounded-full mx-auto mb-4 object-cover"
          />
          <p className="text-white text-xl font-semibold mb-6">{otherUsername}</p>
          <div className="flex gap-4 justify-center">
            <button
              onClick={() => startCall(false)}
              className="w-14 h-14 rounded-full bg-green-500 flex items-center justify-center text-white"
            >
              <Phone className="w-6 h-6" />
            </button>
            <button
              onClick={() => startCall(true)}
              className="w-14 h-14 rounded-full bg-blue-500 flex items-center justify-center text-white"
            >
              <Video className="w-6 h-6" />
            </button>
          </div>
          <p className="text-white/60 text-sm mt-4">Voice or Video call</p>
        </div>
      )}
    </div>
  );
};
