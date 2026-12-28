import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Store,
  Search,
  Users,
  BadgeCheck,
  Handshake,
  Send,
  Check,
  X,
  Repeat2,
  ChevronLeft,
} from 'lucide-react';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import {
  useMarketplaceCreators,
  useMarketplaceOffers,
  useCreateOffer,
  useRespondToOffer,
  type MarketplaceCreator,
  type MarketplaceOffer,
} from '@/hooks/useMarketplace';

const BRAND_GRADIENT =
  'linear-gradient(45deg, #F05000 0%, #F02828 33%, #F00050 66%, #5000A0 100%)';

const formatCount = (count: number) => {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count);
};

const formatRate = (rate?: number | string | null) =>
  rate !== undefined && rate !== null && rate !== ''
    ? `$${Number(rate).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
    : 'Rate on request';

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground',
  accepted: 'bg-green-500/15 text-green-600 dark:text-green-400',
  declined: 'bg-destructive/10 text-destructive',
  countered: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
};

type Tab = 'creators' | 'offers';

const CreatorMarketplace: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('creators');
  const [search, setSearch] = useState('');
  const [niche, setNiche] = useState('');

  // Offer creation dialog
  const [offerFor, setOfferFor] = useState<MarketplaceCreator | null>(null);
  const [offerMessage, setOfferMessage] = useState('');
  const [offerRate, setOfferRate] = useState('');

  // Negotiation dialog
  const [negotiating, setNegotiating] = useState<MarketplaceOffer | null>(null);
  const [counterRate, setCounterRate] = useState('');
  const [respondMessage, setRespondMessage] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const creators = useMarketplaceCreators({
    search: search.trim() || undefined,
    niche: niche.trim() || undefined,
  });
  const offers = useMarketplaceOffers({
    search: search.trim() || undefined,
    niche: niche.trim() || undefined,
  });
  const createOffer = useCreateOffer();
  const respond = useRespondToOffer();

  const niches = useMemo(() => {
    const counts = new Map<string, number>();
    (creators.data ?? []).forEach((c) => {
      const key = c.creator_category?.trim();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [creators.data]);

  const handleCreateOffer = async () => {
    if (!offerFor) return;
    setActionError(null);
    try {
      await createOffer.mutateAsync({
        creator_id: offerFor.user_id,
        message: offerMessage.trim() || undefined,
        rate: offerRate.trim() ? Number(offerRate) : undefined,
      });
      setOfferFor(null);
      setOfferMessage('');
      setOfferRate('');
      setTab('offers');
    } catch (e: any) {
      setActionError(e?.message || 'Could not create offer');
    }
  };

  const handleRespond = async (action: 'accept' | 'decline' | 'counter') => {
    if (!negotiating) return;
    setActionError(null);
    try {
      await respond.mutateAsync({
        id: negotiating.id,
        action,
        rate: action === 'counter' ? Number(counterRate) : undefined,
        message: respondMessage.trim() || undefined,
      });
      setNegotiating(null);
      setCounterRate('');
      setRespondMessage('');
    } catch (e: any) {
      setActionError(e?.message || 'Could not respond to offer');
    }
  };

  // Who can act on an offer right now?
  const myRole = (o: MarketplaceOffer): 'brand' | 'creator' | null =>
    o.brand_id === user?.id ? 'brand' : o.creator_id === user?.id ? 'creator' : null;

  const canCounter = (o: MarketplaceOffer) => myRole(o) === 'creator' && o.status === 'pending';
  const canRespond = (o: MarketplaceOffer) =>
    (o.status === 'pending' && myRole(o) === 'creator') ||
    (o.status === 'countered' && myRole(o) === 'brand');

  const renderCreatorCard = (c: MarketplaceCreator) => {
    const avatar =
      c.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${c.username}`;
    return (
      <div
        key={c.user_id}
        className="rounded-xl border border-border bg-card p-4 flex items-center gap-4 hover:shadow-sm-premium transition-shadow"
      >
        <button onClick={() => navigate(`/profile/${c.user_id}`)} className="shrink-0">
          <Avatar src={avatar} alt={c.username} size="lg" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => navigate(`/profile/${c.user_id}`)}
              className="font-semibold text-sm truncate hover:underline"
            >
              {c.display_name || c.username}
            </button>
            {c.is_verified && <BadgeCheck className="w-4 h-4 text-primary shrink-0" />}
          </div>
          <p className="text-xs text-muted-foreground truncate">@{c.username}</p>
          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
            <span>
              <span className="font-semibold text-foreground">
                {formatCount(c.followers_count ?? 0)}
              </span>{' '}
              followers
            </span>
            <span>
              <span className="font-semibold text-foreground">
                {formatCount(c.posts_count ?? 0)}
              </span>{' '}
              posts
            </span>
          </div>
          {c.creator_category && (
            <Badge
              variant="secondary"
              className="mt-2 text-[11px] font-medium cursor-pointer"
              onClick={() => setNiche(c.creator_category || '')}
            >
              {c.creator_category}
            </Badge>
          )}
        </div>
        <Button
          size="sm"
          className="btn-gradient text-white shrink-0"
          onClick={() => {
            setOfferFor(c);
            setActionError(null);
          }}
        >
          <Handshake className="w-4 h-4 mr-1.5" />
          Offer
        </Button>
      </div>
    );
  };

  const renderOfferCard = (o: MarketplaceOffer) => {
    const role = myRole(o);
    const other =
      role === 'brand'
        ? {
            name: o.creator_display_name || o.creator_username || 'Creator',
            username: o.creator_username,
            avatar: o.creator_avatar_url,
          }
        : {
            name: o.brand_display_name || o.brand_username || 'Brand',
            username: o.brand_username,
            avatar: o.brand_avatar_url,
          };
    return (
      <div key={o.id} className="rounded-xl border border-border bg-card p-4 space-y-2">
        <div className="flex items-center gap-3">
          <Avatar
            src={other.avatar || undefined}
            alt={other.name}
            size="md"
            className="shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm truncate">
              {role === 'brand' ? 'To' : 'From'} {other.name}
              {other.username ? (
                <span className="text-muted-foreground font-normal"> @{other.username}</span>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(o.created_at).toLocaleDateString()}
              {o.niche ? ` · ${o.niche}` : ''}
            </p>
          </div>
          <span
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize shrink-0',
              STATUS_STYLES[o.status] ?? STATUS_STYLES.pending,
            )}
          >
            {o.status}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold" style={{ color: '#F05000' }}>
            {formatRate(o.rate)}
            {o.status === 'countered' && (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                counter rate
              </span>
            )}
          </p>
          {(canRespond(o) || canCounter(o)) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setNegotiating(o);
                setCounterRate(o.rate != null ? String(o.rate) : '');
                setRespondMessage('');
                setActionError(null);
              }}
            >
              <Repeat2 className="w-4 h-4 mr-1.5" />
              Negotiate
            </Button>
          )}
        </div>
        {o.message && (
          <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
            {o.message}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border">
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: BRAND_GRADIENT }}
            >
              <Store className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg font-bold leading-tight">Creator Marketplace</h1>
              <p className="text-xs text-muted-foreground">
                Discover creators and negotiate brand deals
              </p>
            </div>
          </div>
          {/* Tabs */}
          <div className="flex gap-1 mt-4 p-1 rounded-lg bg-muted/60 w-fit">
            {(
              [
                { id: 'creators' as Tab, label: 'Creators', icon: Users },
                { id: 'offers' as Tab, label: 'My offers', icon: Handshake },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-medium transition-colors',
                  tab === id
                    ? 'bg-background shadow-sm text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
          {/* Search + niche */}
          <div className="flex items-center gap-2 mt-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'creators' ? 'Search creators' : 'Search offers'}
                className="pl-9 h-9 text-sm"
              />
            </div>
          </div>
          {niches.length > 0 && tab === 'creators' && (
            <div className="flex gap-2 mt-3 overflow-x-auto pb-1 -mx-1 px-1">
              <button
                onClick={() => setNiche('')}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors',
                  niche === ''
                    ? 'border-transparent text-white'
                    : 'border-border text-muted-foreground hover:text-foreground',
                )}
                style={niche === '' ? { background: BRAND_GRADIENT } : undefined}
              >
                All
              </button>
              {niches.map(([name, count]) => (
                <button
                  key={name}
                  onClick={() => setNiche(niche === name ? '' : name)}
                  className={cn(
                    'px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors capitalize',
                    niche === name
                      ? 'border-transparent text-white'
                      : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                  style={niche === name ? { background: BRAND_GRADIENT } : undefined}
                >
                  {name} {count}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 py-4 space-y-3">
        {tab === 'creators' && (
          <>
            {creators.isLoading && (
              <p className="text-center text-sm text-muted-foreground py-10">Loading creators…</p>
            )}
            {creators.error && (
              <p className="text-center text-sm text-destructive py-10">
                {(creators.error as Error).message}
              </p>
            )}
            {(creators.data ?? []).map(renderCreatorCard)}
            {!creators.isLoading && (creators.data ?? []).length === 0 && (
              <div className="text-center py-16 space-y-2">
                <Users className="w-10 h-10 mx-auto text-muted-foreground" />
                <p className="font-medium">No creators found</p>
                <p className="text-sm text-muted-foreground">
                  Creators and businesses appear here once they set up their profiles.
                </p>
              </div>
            )}
          </>
        )}

        {tab === 'offers' && (
          <>
            {offers.isLoading && (
              <p className="text-center text-sm text-muted-foreground py-10">Loading offers…</p>
            )}
            {offers.error && (
              <p className="text-center text-sm text-destructive py-10">
                {(offers.error as Error).message}
              </p>
            )}
            {(offers.data ?? []).map(renderOfferCard)}
            {!offers.isLoading && (offers.data ?? []).length === 0 && (
              <div className="text-center py-16 space-y-2">
                <Handshake className="w-10 h-10 mx-auto text-muted-foreground" />
                <p className="font-medium">No offers yet</p>
                <p className="text-sm text-muted-foreground">
                  Send an offer from the Creators tab to start a brand deal.
                </p>
                <Button size="sm" variant="outline" onClick={() => setTab('creators')}>
                  Browse creators
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Create-offer dialog */}
      <Dialog open={!!offerFor} onOpenChange={(open) => !open && setOfferFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send an offer</DialogTitle>
            <DialogDescription>
              {offerFor ? (
                <>
                  Pitch <span className="font-medium text-foreground">@{offerFor.username}</span>
                  {offerFor.creator_category ? ` · ${offerFor.creator_category}` : ''}
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {offerFor && (
              <div className="flex items-center gap-3">
                <Avatar
                  src={offerFor.avatar_url || undefined}
                  alt={offerFor.username}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">
                    {offerFor.display_name || offerFor.username}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatCount(offerFor.followers_count ?? 0)} followers
                  </p>
                </div>
              </div>
            )}
            <Textarea
              value={offerMessage}
              onChange={(e) => setOfferMessage(e.target.value)}
              placeholder="Describe the collaboration (campaign, deliverables, timeline)…"
              maxLength={2000}
              className="min-h-[96px] text-sm"
            />
            <Input
              type="number"
              min={0}
              step="0.01"
              value={offerRate}
              onChange={(e) => setOfferRate(e.target.value)}
              placeholder="Offer rate (USD, optional)"
              className="h-9 text-sm"
            />
            {actionError && <p className="text-sm text-destructive">{actionError}</p>}
            <Button
              className="w-full btn-gradient text-white"
              disabled={createOffer.isPending || !offerFor}
              onClick={handleCreateOffer}
            >
              <Send className="w-4 h-4 mr-1.5" />
              {createOffer.isPending ? 'Sending…' : 'Send offer'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Negotiate dialog */}
      <Dialog open={!!negotiating} onOpenChange={(open) => !open && setNegotiating(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Negotiate offer
              {negotiating && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize',
                    STATUS_STYLES[negotiating.status] ?? STATUS_STYLES.pending,
                  )}
                >
                  {negotiating.status}
                </span>
              )}
            </DialogTitle>
            <DialogDescription>
              {negotiating
                ? `Current rate: ${formatRate(negotiating.rate)}`
                : null}
            </DialogDescription>
          </DialogHeader>
          {negotiating && (
            <div className="space-y-3">
              {negotiating.message && (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                  {negotiating.message}
                </p>
              )}
              {canCounter(negotiating) && (
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={counterRate}
                  onChange={(e) => setCounterRate(e.target.value)}
                  placeholder="Your counter rate (USD)"
                  className="h-9 text-sm"
                />
              )}
              <Textarea
                value={respondMessage}
                onChange={(e) => setRespondMessage(e.target.value)}
                placeholder="Message (optional)…"
                maxLength={2000}
                className="min-h-[72px] text-sm"
              />
              {actionError && <p className="text-sm text-destructive">{actionError}</p>}
              <div className="flex flex-wrap gap-2">
                {canCounter(negotiating) && (
                  <Button
                    className="flex-1 btn-gradient text-white"
                    disabled={respond.isPending || !counterRate.trim() || Number(counterRate) < 0}
                    onClick={() => handleRespond('counter')}
                  >
                    <Repeat2 className="w-4 h-4 mr-1.5" />
                    Counter
                  </Button>
                )}
                {canRespond(negotiating) && (
                  <>
                    <Button
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                      disabled={respond.isPending}
                      onClick={() => handleRespond('accept')}
                    >
                      <Check className="w-4 h-4 mr-1.5" />
                      Accept
                    </Button>
                    <Button
                      className="flex-1"
                      variant="outline"
                      disabled={respond.isPending}
                      onClick={() => handleRespond('decline')}
                    >
                      <X className="w-4 h-4 mr-1.5" />
                      Decline
                    </Button>
                  </>
                )}
              </div>
              {canCounter(negotiating) && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <ChevronLeft className="w-3 h-3" />
                  The brand will then accept or decline your counter.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CreatorMarketplace;