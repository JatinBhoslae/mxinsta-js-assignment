import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Gift, Send, ShoppingBag, X, Users, Plus, Trash2, Ban, RotateCcw, VideoOff, DollarSign, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import {
  useLiveStream,
  useLiveChat,
  useSendLiveChat,
  useSendLiveLike,
  useLiveLikes,
  useLivePresence,
  useEndLive,
  useLiveProducts,
  useAttachLiveProduct,
  useDetachLiveProduct,
  useLiveBans,
  useBanFromLive,
  useUnbanFromLive,
  useDeleteLiveMessage,
  uploadLiveReplay,
  getReplaySignedUrl,
  type LiveChatMessage,
  type LiveLikeEvent,
} from '@/hooks/useLive';
import { useAgoraLive } from '@/hooks/useAgoraLive';
import { useMyProducts } from '@/hooks/useProducts';
import { GiftPicker } from '@/components/monetization/GiftPicker';
import { useTotalTips, useSendTip, useLiveTips } from '@/hooks/useLiveTips';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const LiveViewer: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: live, isLoading } = useLiveStream(id);
  const messages = useLiveChat(id);
  const send = useSendLiveChat();
  const end = useEndLive();
  const viewers = useLivePresence(id);
  const bans = useLiveBans(id);
  const [peak, setPeak] = useState(0);
  const [text, setText] = useState('');
  const [giftOpen, setGiftOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [tipAmount, setTipAmount] = useState<number>(2);
  const [tipCustom, setTipCustom] = useState<string>('');
  const [tipMessage, setTipMessage] = useState<string>('');
  const [floats, setFloats] = useState<{ id: number; amount: number }[]>([]);
  // Floating hearts (item #8): local animation state fed by own taps +
  // realtime like events from other viewers.
  const [hearts, setHearts] = useState<{ id: number; x: number; scale: number }[]>([]);
  const heartIdRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isHost = !!user && !!live && user.id === live.creator_id;
  const isEnded = live?.status !== 'live';
  const iAmBanned = !!user && bans.has(user.id);

  const { data: liveProducts = [] } = useLiveProducts(id);

  // Live tips
  const { data: totalTips = 0 } = useTotalTips(id);
  const { data: recentTips = [] } = useLiveTips(id);
  const sendTip = useSendTip();
  const floatIdRef = useRef(0);
  // Tip/badge senders ticker: show the most recent tip while the stream is
  // live, refreshed as new tips land (query invalidated on send).
  const latestTip = recentTips[0];

  // Floating hearts (item #8): spawn a rising heart, optionally persist it.
  const sendLike = useSendLiveLike();
  const spawnHeart = React.useCallback(() => {
    const hid = ++heartIdRef.current;
    setHearts((prev) => [
      ...prev.slice(-24), // cap concurrent hearts to keep it lightweight
      { id: hid, x: Math.random() * 80 - 40, scale: 0.8 + Math.random() * 0.6 },
    ]);
    setTimeout(() => setHearts((prev) => prev.filter((h) => h.id !== hid)), 2000);
  }, []);
  useLiveLikes(id, () => spawnHeart());
  const onHeart = () => {
    spawnHeart();
    if (user && id && !iAmBanned) sendLike.mutate({ liveId: id });
  };

  // Agora media only; existing chat, likes and database lifecycle remain unchanged.
  const rtc = useAgoraLive(id, !!user && !!live && !isEnded, isHost);
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const [replayUrl, setReplayUrl] = useState<string | null>(null);
  const [uploadingReplay, setUploadingReplay] = useState(false);

  // Native video keeps the existing layout and allows a user gesture if autoplay is blocked.
  const [audioBlocked, setAudioBlocked] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isEnded) return;
    video.srcObject = isHost ? rtc.localStream : rtc.remoteStream;
    setAudioBlocked(false);
    if (video.srcObject) video.play().catch(() => setAudioBlocked(true));
  }, [isHost, isEnded, rtc.localStream, rtc.remoteStream]);

  // Host: record for replay.
  useEffect(() => {
    if (!isHost || !rtc.localStream || isEnded) return;
    if (recorderRef.current) return;
    try {
      const mime =
        MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
      const rec = new MediaRecorder(rtc.localStream, { mimeType: mime, videoBitsPerSecond: 1_500_000 });
      recordedChunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && recordedChunksRef.current.push(e.data);
      rec.start(2000);
      recorderRef.current = rec;
    } catch (e) {
      /* recording unsupported in some browsers */
    }
  }, [isHost, rtc.localStream, isEnded]);

  // Stop a recording when leaving the page or when the live ends externally.
  useEffect(() => () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    recorderRef.current = null;
  }, [id, isEnded]);

  // Load replay if stream ended.
  useEffect(() => {
    if (isEnded && live?.replay_url) {
      getReplaySignedUrl(live.replay_url).then((u) => setReplayUrl(u));
    }
  }, [isEnded, live?.replay_url]);

  useEffect(() => {
    setPeak((p) => Math.max(p, viewers));
  }, [viewers]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const visibleMessages = useMemo(
    () => messages.filter((m) => !bans.has(m.user_id) || m.user_id === user?.id),
    [messages, bans, user?.id]
  );

  const onSend = async () => {
    if (!id || !text.trim()) return;
    if (iAmBanned) {
      toast({ title: 'Muted', description: 'You are banned from this live chat.', variant: 'destructive' });
      return;
    }
    try {
      await send.mutateAsync({ liveId: id, text });
      setText('');
    } catch {
      /* error toast handled by the mutation */
    }
  };

  const onSendTip = async () => {
    if (!id) return;
    const custom = parseFloat(tipCustom);
    const amount = !isNaN(custom) && custom > 0 ? custom : tipAmount;
    if (!amount || amount <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' });
      return;
    }
    try {
      await sendTip.mutateAsync({ liveId: id, amount, message: tipMessage });
      // Trigger floating gift animation.
      const fid = ++floatIdRef.current;
      setFloats((prev) => [...prev, { id: fid, amount }]);
      setTimeout(() => setFloats((prev) => prev.filter((f) => f.id !== fid)), 2100);
      setTipOpen(false);
      setTipCustom('');
      setTipMessage('');
      setTipAmount(2);
    } catch {
      /* error handled in mutation */
    }
  };

  const onEnd = async () => {
    if (!id || !user) return;
    let replayPath: string | null = null;
    try {
      // Stop recorder and wait for final chunk.
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        setUploadingReplay(true);
        const stopped: Promise<void> = new Promise((resolve) => {
          rec.onstop = () => resolve();
        });
        rec.stop();
        await stopped;
        const blob = new Blob(recordedChunksRef.current, { type: rec.mimeType || 'video/webm' });
        if (blob.size > 0) {
          replayPath = await uploadLiveReplay(user.id, id, blob);
        }
      }
    } catch (e: unknown) {
      toast({ title: 'Replay upload failed', description: e instanceof Error ? e.message : String(e), variant: 'destructive' });
    } finally {
      setUploadingReplay(false);
    }
    try {
      await end.mutateAsync({ id, peak, replayPath });
      rtc.stop();
      navigate(-1);
    } catch (e) {
      toast({ title: 'Could not end live', description: e instanceof Error ? e.message : String(e), variant: 'destructive' });
    }
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-black text-white">Loading…</div>;
  }
  if (!live) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-black text-white gap-3">
        <p>Live not found.</p>
        <Button variant="secondary" onClick={() => navigate(-1)}>Go back</Button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black text-white flex flex-col z-50">
      {/* Video */}
      {isEnded && replayUrl ? (
        <video
          key={replayUrl}
          src={replayUrl}
          controls
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-contain bg-black"
        />
      ) : isEnded ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 gap-2 bg-gradient-to-br from-[#5000A0] via-black to-[#F05000]">
          <VideoOff className="w-10 h-10" />
          <p className="text-sm">
            {live.replay_url
              ? 'This live has ended — loading replay…'
              : isEnded && !live.ended_at
              ? 'Waiting for the host to end the stream…'
              : 'This live has ended — no replay available.'}
          </p>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isHost}
            className="absolute inset-0 w-full h-full object-cover bg-black"
          />
          {(!rtc.localStream && isHost || !rtc.remoteStream && !isHost || rtc.error || audioBlocked || rtc.connState === 'disconnected') && (
            <div className="absolute inset-0 z-30 flex flex-col gap-3 items-center justify-center text-white text-sm px-8 text-center pointer-events-none">
              <p>{rtc.error || (audioBlocked ? 'Tap to play audio and video' : rtc.connState === 'disconnected' ? 'Disconnected from broadcast' : isHost ? 'Starting your broadcast…' : 'Waiting for host broadcast…')}</p>
              {(rtc.error || rtc.connState === 'disconnected') && <Button className="pointer-events-auto" onClick={rtc.retry}>Retry connection</Button>}
              {audioBlocked && <Button className="pointer-events-auto" onClick={() => videoRef.current?.play().then(() => setAudioBlocked(false)).catch(() => {})}>Play stream</Button>}
            </div>
          )}
        </>
      )}

      {/* Dim gradient */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

      {/* Floating tip animations */}
      <div className="absolute inset-0 pointer-events-none z-20 flex items-end justify-center pb-32">
        {floats.map((f) => (
          <div
            key={f.id}
            className="absolute bottom-0 flex flex-col items-center animate-tip-float"
          >
            <Gift className="w-10 h-10 text-pink-400 drop-shadow-lg" />
            <span className="mt-1 text-sm font-bold text-white drop-shadow-lg">
              ${f.amount.toFixed(2)}
            </span>
          </div>
        ))}
      </div>

      {/* Floating heart animations (item #8) */}
      {!isEnded && (
        <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          {hearts.map((h) => (
            <div
              key={h.id}
              className="absolute bottom-24 animate-float-heart"
              style={{
                left: `calc(50% + ${h.x}px)`,
                transform: `scale(${h.scale})`,
              }}
            >
              <Heart className="w-8 h-8 fill-pink-500 text-pink-500 drop-shadow-lg" />
            </div>
          ))}
        </div>
      )}

      {/* Top bar */}
      <div className="relative z-10 flex items-start justify-between p-3 gap-2">
        <div className="flex items-center gap-2 bg-black/50 backdrop-blur rounded-full pr-3 pl-1 py-1">
          <img
            src={live.profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${live.profile?.username}`}
            alt={live.profile?.username}
            className="w-8 h-8 rounded-full object-cover"
          />
          <div className="text-sm">
            <div className="flex items-center gap-1.5 leading-tight">
              <span className="font-semibold">{live.profile?.username}</span>
              <span className="bg-gradient-to-r from-[#F05000] via-[#F00050] to-[#5000A0] text-white text-[10px] font-bold px-1.5 py-px rounded uppercase tracking-wide">
                Host
              </span>
            </div>
            {live.title && <div className="text-xs text-white/70 leading-tight truncate max-w-[160px]">{live.title}</div>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="bg-red-600 text-white text-xs font-bold px-2 py-1 rounded uppercase tracking-wide">
            {isEnded ? (replayUrl ? 'Replay' : 'Ended') : 'Live'}
          </span>
          {!isEnded && (
            <span className="flex items-center gap-1 bg-black/50 backdrop-blur text-xs px-2 py-1 rounded">
              <Users className="w-3 h-3" /> {viewers}
            </span>
          )}
          {isHost && totalTips > 0 && (
            <span className="flex items-center gap-1 bg-pink-600/80 backdrop-blur text-xs font-semibold px-2 py-1 rounded">
              <Gift className="w-3 h-3" /> ${totalTips.toFixed(2)}
            </span>
          )}
          <button
            onClick={() => navigate(-1)}
            className="bg-black/50 backdrop-blur rounded-full p-2"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Featured product */}
      {liveProducts.length > 0 && !isEnded && (
        <button
          onClick={() => setProductsOpen(true)}
          className="relative z-10 mx-3 mt-2 self-start flex items-center gap-2 bg-black/60 backdrop-blur rounded-xl p-2 pr-4 max-w-[260px]"
        >
          {liveProducts[0].image_url ? (
            <img src={liveProducts[0].image_url} className="w-10 h-10 rounded object-cover" alt="" />
          ) : (
            <div className="w-10 h-10 rounded bg-white/10 flex items-center justify-center"><ShoppingBag className="w-4 h-4" /></div>
          )}
          <div className="text-left">
            <div className="text-xs text-white/70">Featured product</div>
            <div className="text-sm font-semibold truncate">{liveProducts[0].product?.name}</div>
          </div>
        </button>
      )}

      {/* Tip/badge senders ticker */}
      {!isEnded && latestTip && (
        <div
          key={latestTip.id}
          className="relative z-10 mx-3 mt-2 self-start flex items-center gap-2 bg-black/60 backdrop-blur rounded-full px-3 py-1.5 max-w-[260px]"
        >
          <Gift className="w-3.5 h-3.5 text-[#F05000] flex-shrink-0" />
          <span className="text-xs text-white/85 truncate">
            <span className="font-semibold text-white">{latestTip.sender?.username || 'Someone'}</span>{' '}
            tipped ${Number(latestTip.amount).toFixed(2)}
          </span>
        </div>
      )}

      <div className="flex-1" />

      {/* Chat overlay */}
      {!isEnded && (
        <div className="relative z-10 px-3 pb-2 max-h-[45%] overflow-y-auto flex flex-col gap-1 hide-scrollbar">
          {visibleMessages.slice(-30).map((m) => (
            <ChatBubble
              key={m.id}
              m={m}
              isHost={isHost}
              hostId={live.creator_id}
              liveId={live.id}
              isBanned={bans.has(m.user_id)}
            />
          ))}
          <div ref={chatEndRef} />
        </div>
      )}

      {/* Bottom actions */}
      {!isEnded && (
        <div className="relative z-10 p-3 flex items-center gap-2">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onSend()}
            placeholder={
              !user ? 'Sign in to chat' : iAmBanned ? 'You are muted' : 'Comment…'
            }
            disabled={!user || iAmBanned}
            className="flex-1 bg-white/10 border-white/20 text-white placeholder:text-white/60 rounded-full"
          />
          <button
            onClick={onSend}
            disabled={!text.trim() || iAmBanned}
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center disabled:opacity-40"
            aria-label="Send"
          >
            <Send className="w-5 h-5" />
          </button>
          {liveProducts.length > 0 && (
            <button
              onClick={() => setProductsOpen(true)}
              className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
              aria-label="Shop"
            >
              <ShoppingBag className="w-5 h-5" />
            </button>
          )}
          {!isHost && user && (
            <>
              <button
                onClick={onHeart}
                disabled={!user}
                className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center disabled:opacity-40 active:scale-90 transition-transform"
                aria-label="Send love"
              >
                <Heart className="w-5 h-5 fill-pink-500 text-pink-500" />
              </button>
              <button
                onClick={() => setTipOpen(true)}
                className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F05000] to-[#F00050] flex items-center justify-center"
                aria-label="Send tip"
              >
                <DollarSign className="w-5 h-5" />
              </button>
              <button
                onClick={() => setGiftOpen(true)}
                className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F02828] to-[#5000A0] flex items-center justify-center"
                aria-label="Send gift"
              >
                <Gift className="w-5 h-5" />
              </button>
            </>
          )}
          {isHost && (
            <>
              <button
                onClick={() => setManageOpen(true)}
                className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
                aria-label="Add product"
              >
                <Plus className="w-5 h-5" />
              </button>
              <Button
                onClick={onEnd}
                disabled={uploadingReplay || end.isPending}
                className="rounded-full bg-red-600 hover:bg-red-700 text-white h-10 px-4"
              >
                {uploadingReplay ? 'Saving…' : 'End'}
              </Button>
            </>
          )}
        </div>
      )}
      {isEnded && (
        <div className="relative z-10 p-3">
          <Button className="w-full" onClick={() => navigate(-1)}>Close</Button>
        </div>
      )}

      {/* Gift picker */}
      {user && !isHost && (
        <GiftPicker
          open={giftOpen}
          onOpenChange={setGiftOpen}
          recipientId={live.creator_id}
          contextType="live"
          contextId={live.id}
        />
      )}

      {/* Tip dialog */}
      {user && !isHost && (
        <Dialog open={tipOpen} onOpenChange={setTipOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Send a tip</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 5, 10].map((amt) => (
                  <button
                    key={amt}
                    onClick={() => {
                      setTipAmount(amt);
                      setTipCustom('');
                    }}
                    className={cn(
                      'py-2 rounded-lg border text-sm font-semibold transition-all',
                      tipCustom === '' && tipAmount === amt
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Custom amount"
                  value={tipCustom}
                  onChange={(e) => setTipCustom(e.target.value)}
                  className="pl-7"
                />
              </div>
              <Input
                placeholder="Add a message (optional)"
                value={tipMessage}
                onChange={(e) => setTipMessage(e.target.value)}
                maxLength={140}
              />
            </div>
            <DialogFooter>
              <Button onClick={onSendTip} disabled={sendTip.isPending} className="w-full">
                {sendTip.isPending ? 'Sending…' : 'Send Tip'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Products sheet */}
      <Sheet open={productsOpen} onOpenChange={setProductsOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[70vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Shop this live</SheetTitle>
          </SheetHeader>
          <div className="grid grid-cols-2 gap-3 mt-4">
            {liveProducts.map((lp: any) => (
              <div key={lp.id} className="border border-border rounded-xl overflow-hidden">
                {lp.image_url && <img src={lp.image_url} className="w-full aspect-square object-cover" alt="" />}
                <div className="p-2">
                  <div className="text-sm font-medium truncate">{lp.product?.name}</div>
                  <div className="text-sm text-primary font-semibold">${Number(lp.product?.price ?? 0).toFixed(2)}</div>
                </div>
              </div>
            ))}
            {liveProducts.length === 0 && (
              <div className="col-span-2 text-center text-sm text-muted-foreground py-6">No products yet.</div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {isHost && <HostProductManager open={manageOpen} onOpenChange={setManageOpen} liveId={live.id} attached={liveProducts} />}
    </div>
  );
};

// Chat bubble with host-only moderation menu.
const ChatBubble: React.FC<{
  m: LiveChatMessage;
  isHost: boolean;
  hostId?: string;
  liveId: string;
  isBanned: boolean;
}> = ({ m, isHost, hostId, liveId, isBanned }) => {
  const del = useDeleteLiveMessage();
  const ban = useBanFromLive();
  const unban = useUnbanFromLive();

  const bubble = (
    <div className="flex items-start gap-2">
      <img
        src={m.profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.profile?.username || m.user_id}`}
        alt=""
        className="w-6 h-6 rounded-full object-cover mt-0.5 flex-shrink-0"
      />
      <div className="bg-black/50 backdrop-blur rounded-2xl px-3 py-1.5 max-w-[85%]">
        <span className="text-xs font-semibold text-white/80 mr-1">
          {m.profile?.username || 'user'}
          {!!hostId && m.user_id === hostId && (
            <span className="ml-1 text-[10px] font-bold text-[#F05000] uppercase">host</span>
          )}
        </span>
        <span className="text-sm break-words">{m.text}</span>
      </div>
    </div>
  );

  if (!isHost) return bubble;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="text-left">{bubble}</button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuItem onClick={() => del.mutate(m.id)} className="text-destructive">
          <Trash2 className="w-4 h-4 mr-2" /> Delete message
        </DropdownMenuItem>
        {isBanned ? (
          <DropdownMenuItem onClick={() => unban.mutate({ liveId, userId: m.user_id })}>
            <RotateCcw className="w-4 h-4 mr-2" /> Unban user
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => ban.mutate({ liveId, userId: m.user_id })} className="text-destructive">
            <Ban className="w-4 h-4 mr-2" /> Ban from chat
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const HostProductManager: React.FC<{
  open: boolean;
  onOpenChange: (o: boolean) => void;
  liveId: string;
  attached: any[];
}> = ({ open, onOpenChange, liveId, attached }) => {
  const { data: myProducts = [] } = useMyProducts();
  const attach = useAttachLiveProduct();
  const detach = useDetachLiveProduct();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[80vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Feature products</SheetTitle>
        </SheetHeader>
        <div className="space-y-2 mt-4">
          {myProducts.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">
              You have no shop products yet.
            </p>
          )}
          {myProducts.map((p: any, idx: number) => {
            const attachedRow = attached.find((a) => a.product_id === p.id);
            const isAttached = !!attachedRow;
            return (
              <div key={p.id} className="flex items-center gap-3 border border-border rounded-lg p-2">
                {p.images?.[0]?.image_url && (
                  <img src={p.images[0].image_url} className="w-12 h-12 rounded object-cover" alt="" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted-foreground">${Number(p.price).toFixed(2)}</div>
                </div>
                <Button
                  size="sm"
                  variant={isAttached ? 'outline' : 'default'}
                  onClick={() =>
                    isAttached
                      ? detach.mutate({ id: attachedRow.id, liveId })
                      : attach.mutate({ liveId, productId: p.id, position: idx })
                  }
                >
                  {isAttached ? 'Remove' : 'Feature'}
                </Button>
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default LiveViewer;
