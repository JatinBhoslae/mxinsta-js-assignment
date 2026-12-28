import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useLiveRoomChat, useSendLiveRoomChat } from '@/hooks/useLiveRooms';

/** One native audio player per approved guest. No guest video is subscribed. */
export function GuestAudio({ track, muted, username }: { track: MediaStreamTrack; muted: boolean; username: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let active = true;
    audio.srcObject = new MediaStream([track]);
    audio.play().then(() => { if (active) setBlocked(false); }).catch(() => { if (active) setBlocked(true); });
    return () => { active = false; audio.pause(); audio.srcObject = null; };
  }, [track, muted]);
  return <>
    <audio ref={audioRef} autoPlay muted={muted} />
    {blocked && !muted && <Button type="button" size="sm" onClick={() => { void audioRef.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true)); }}>Play @{username} audio</Button>}
  </>;
}

export function LiveRoomChat({ roomId }: { roomId: string }) {
  const messages = useLiveRoomChat(roomId, true);
  const send = useSendLiveRoomChat();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const lastId = messages.data?.[messages.data.length - 1]?.id;
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: 'nearest' }); }, [lastId, open]);
  return <section className="max-w-xl mx-auto space-y-2">
    <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide chat' : 'Open live chat'}</Button>
    {open && <>
      <div className="max-h-32 overflow-y-auto bg-white/5 rounded-lg px-3 py-2 space-y-1 text-sm" role="log" aria-label="Live room chat">
        {messages.isError && <p className="text-red-400">Could not load chat.</p>}
        {!messages.isError && !messages.data?.length && <p className="text-white/60">No messages yet.</p>}
        {messages.data?.map(m => <p key={m.id} className="break-words"><span className="font-semibold text-white/80">@{m.username}: </span>{m.text}</p>)}
        <div ref={end} />
      </div>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); const value = text.trim(); if (!value || send.isPending) return; send.mutate({ roomId, text: value }, { onSuccess: () => setText('') }); }}>
        <input className="min-w-0 flex-1 rounded-md bg-white/10 px-3 py-2 text-white text-sm" aria-label="Chat message" placeholder="Send a message…" maxLength={500} value={text} onChange={e => setText(e.target.value)} />
        <Button size="sm" type="submit" disabled={!text.trim() || send.isPending}>Send</Button>
      </form>
      {send.isError && <p role="alert" className="text-red-400 text-xs">{send.error.message}</p>}
    </>}
  </section>;
}
