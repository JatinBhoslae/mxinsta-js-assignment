import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchIcon } from '@/components/icons/InstagramIcons';
import { ExploreGrid } from '@/components/explore/ExploreGrid';
import { useSearchProfiles, Profile } from '@/hooks/useProfile';
import { useSearchHashtags, Hashtag } from '@/hooks/useHashtags';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { useDebounce } from '@/hooks/useDebounce';

/* ------------------------------------------------------------------ */
/* Small inline icons (not present in InstagramIcons yet)             */
/* ------------------------------------------------------------------ */
const HashtagIcon = ({ className = '' }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="4" y1="9" x2="20" y2="9" strokeLinecap="round" />
    <line x1="4" y1="15" x2="20" y2="15" strokeLinecap="round" />
    <line x1="10" y1="3" x2="8" y2="21" strokeLinecap="round" />
    <line x1="16" y1="3" x2="14" y2="21" strokeLinecap="round" />
  </svg>
);

const LocationIcon = ({ className = '' }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" strokeLinejoin="round" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

const CloseIcon = ({ className = '' }: { className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */
type SearchTab = 'accounts' | 'tags' | 'places';

interface RecentSearch {
  type: 'account' | 'hashtag';
  id: string;
  name: string;       // username (account) or hashtag name without # (hashtag)
  avatar_url?: string | null;
  posts_count?: number;
}

const RECENT_SEARCHES_KEY = 'mxinsta:recent-searches';
const MAX_RECENT = 12;

const TOPIC_CHANNELS = [
  { label: 'For You', hashtag: null as string | null },
  { label: 'Travel', hashtag: 'travel' },
  { label: 'Art', hashtag: 'art' },
  { label: 'Sports', hashtag: 'sports' },
  { label: 'Food', hashtag: 'food' },
  { label: 'Fashion', hashtag: 'fashion' },
  { label: 'Music', hashtag: 'music' },
  { label: 'DIY', hashtag: 'diy' },
];

/* ------------------------------------------------------------------ */
/* Recent searches helpers                                            */
/* ------------------------------------------------------------------ */
const loadRecentSearches = (): RecentSearch[] => {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveRecentSearches = (items: RecentSearch[]) => {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    /* ignore */
  }
};

const addRecentSearch = (item: RecentSearch) => {
  const current = loadRecentSearches();
  // De-dupe by type+id
  const filtered = current.filter((r) => !(r.type === item.type && r.id === item.id));
  saveRecentSearches([item, ...filtered]);
};

const removeRecentSearch = (item: RecentSearch) => {
  const current = loadRecentSearches();
  saveRecentSearches(current.filter((r) => !(r.type === item.type && r.id === item.id)));
};

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */
const Explore = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [activeTab, setActiveTab] = useState<SearchTab>('accounts');
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [activeTopic, setActiveTopic] = useState<string>('For You');

  const debouncedQuery = useDebounce(searchQuery, 300);
  const { data: searchResults, isLoading: profilesLoading } = useSearchProfiles(debouncedQuery);
  const { data: hashtagResults, isLoading: hashtagsLoading } = useSearchHashtags(debouncedQuery);

  const isSearching = isSearchFocused && searchQuery.length > 0;
  const showRecent = isSearchFocused && searchQuery.length === 0;

  // Load recent searches on mount
  useEffect(() => {
    setRecentSearches(loadRecentSearches());
  }, []);

  // Refresh recent searches whenever the dropdown is opened
  useEffect(() => {
    if (showRecent) {
      setRecentSearches(loadRecentSearches());
    }
  }, [showRecent]);

  const handleClearSearch = () => {
    setSearchQuery('');
    setIsSearchFocused(false);
    setActiveTab('accounts');
  };

  const goToProfile = (profile: Profile) => {
    addRecentSearch({
      type: 'account',
      id: profile.user_id,
      name: profile.username,
      avatar_url: profile.avatar_url,
    });
    handleClearSearch();
    navigate(`/profile/${profile.user_id}`);
  };

  const goToHashtag = (tag: Hashtag) => {
    addRecentSearch({
      type: 'hashtag',
      id: tag.name,
      name: tag.name,
      posts_count: tag.posts_count,
    });
    handleClearSearch();
    navigate(`/hashtag/${tag.name}`);
  };

  const goToRecent = (item: RecentSearch) => {
    if (item.type === 'account') {
      navigate(`/profile/${item.id}`);
    } else {
      navigate(`/hashtag/${item.name}`);
    }
    handleClearSearch();
  };

  const handleRemoveRecent = (e: React.MouseEvent, item: RecentSearch) => {
    e.stopPropagation();
    removeRecentSearch(item);
    setRecentSearches(loadRecentSearches());
  };

  const handleTopicClick = (label: string, hashtag: string | null) => {
    setActiveTopic(label);
    if (hashtag) {
      navigate(`/hashtag/${hashtag}`);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Render helpers                                                   */
  /* ---------------------------------------------------------------- */
  const renderTabs = () => (
    <div className="flex border-b border-border">
      {([
        { key: 'accounts' as SearchTab, label: 'Accounts' },
        { key: 'tags' as SearchTab, label: 'Tags' },
        { key: 'places' as SearchTab, label: 'Places' },
      ]).map((tab) => (
        <button
          key={tab.key}
          onClick={() => setActiveTab(tab.key)}
          className={`flex-1 py-3 text-sm border-b-2 transition-colors duration-200 ${
            activeTab === tab.key ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  const renderAccounts = () => {
    if (profilesLoading) {
      return (
        <div className="p-4 text-center text-muted-foreground">
          <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-primary mx-auto"></div>
        </div>
      );
    }
    if (searchResults && searchResults.length > 0) {
      return (
        <div className="py-2">
          {searchResults.map((profile: Profile) => (
            <button
              key={profile.id}
              onClick={() => goToProfile(profile)}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-muted/50 transition-colors duration-150"
            >
              <Avatar
                src={profile.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.username}`}
                alt={profile.username}
                size="md"
              />
              <div className="flex-1 text-left">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-sm">{profile.username}</span>
                  {profile.is_verified && <VerifiedBadge className="w-4 h-4" />}
                </div>
                <span className="text-sm text-muted-foreground">{profile.display_name}</span>
              </div>
            </button>
          ))}
        </div>
      );
    }
    return (
      <div className="p-8 text-center text-muted-foreground">
        <p>No accounts found for "{debouncedQuery}"</p>
      </div>
    );
  };

  const renderTags = () => {
    if (hashtagsLoading) {
      return (
        <div className="p-4 text-center text-muted-foreground">
          <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-primary mx-auto"></div>
        </div>
      );
    }
    if (hashtagResults && hashtagResults.length > 0) {
      return (
        <div className="py-2">
          {hashtagResults.map((tag: Hashtag) => (
            <button
              key={tag.id}
              onClick={() => goToHashtag(tag)}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-muted/50 transition-colors duration-150"
            >
              <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center text-muted-foreground shrink-0">
                <HashtagIcon className="w-6 h-6" />
              </div>
              <div className="flex-1 text-left">
                <span className="font-semibold text-sm block">#{tag.name}</span>
                <span className="text-sm text-muted-foreground">
                  {tag.posts_count?.toLocaleString() ?? 0} posts
                </span>
              </div>
            </button>
          ))}
        </div>
      );
    }
    return (
      <div className="p-8 text-center text-muted-foreground">
        <p>No tags found for "{debouncedQuery}"</p>
      </div>
    );
  };

  const renderPlaces = () => (
    <div className="flex flex-col items-center justify-center py-16 text-center px-4">
      <LocationIcon className="w-12 h-12 text-muted-foreground mb-3" />
      <p className="text-base font-semibold mb-1">Place search coming soon</p>
      <p className="text-sm text-muted-foreground max-w-xs">
        We're working on letting you search for posts by location. Check back soon!
      </p>
    </div>
  );

  const renderActiveTab = () => {
    if (activeTab === 'accounts') return renderAccounts();
    if (activeTab === 'tags') return renderTags();
    return renderPlaces();
  };

  const renderRecent = () => {
    if (recentSearches.length === 0) {
      return (
        <div className="p-8 text-center text-muted-foreground">
          <p className="text-sm">No recent searches.</p>
        </div>
      );
    }
    return (
      <div className="py-2">
        <div className="px-4 py-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-muted-foreground">Recent</span>
          <button
            onClick={() => {
              saveRecentSearches([]);
              setRecentSearches([]);
            }}
            className="text-sm text-primary font-semibold hover:opacity-70 transition-opacity"
          >
            Clear all
          </button>
        </div>
        {recentSearches.map((item) => (
          <div
            key={`${item.type}-${item.id}`}
            onClick={() => goToRecent(item)}
            className="w-full flex items-center gap-3 px-4 py-2 hover:bg-muted/50 transition-colors duration-150 cursor-pointer"
          >
            {item.type === 'account' ? (
              <Avatar
                src={item.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${item.name}`}
                alt={item.name}
                size="md"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center text-muted-foreground shrink-0">
                <HashtagIcon className="w-6 h-6" />
              </div>
            )}
            <div className="flex-1 text-left">
              <span className="font-semibold text-sm block">
                {item.type === 'account' ? item.name : `#${item.name}`}
              </span>
              <span className="text-sm text-muted-foreground">
                {item.type === 'account' ? 'Account' : `${item.posts_count?.toLocaleString() ?? 0} posts`}
              </span>
            </div>
            <button
              onClick={(e) => handleRemoveRecent(e, item)}
              className="p-1.5 rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              aria-label="Remove recent search"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    );
  };

  const renderTopicChannels = () => (
    <div className="sticky top-[57px] glass-premium z-30 border-b border-border/50">
      <div className="flex gap-2 overflow-x-auto px-4 py-2.5 no-scrollbar">
        {TOPIC_CHANNELS.map((topic) => {
          const isActive = activeTopic === topic.label;
          return (
            <button
              key={topic.label}
              onClick={() => handleTopicClick(topic.label, topic.hashtag)}
              className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-colors duration-200 active:scale-95 transition-transform duration-150 whitespace-nowrap ${
                isActive
                  ? 'bg-foreground text-background'
                  : 'bg-secondary text-foreground hover:bg-muted'
              }`}
            >
              {topic.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Search bar */}
      <div className="sticky top-0 z-40 glass-premium border-b border-border/50 px-4 py-2">
        <div className="relative">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            className="w-full input-premium rounded-lg py-2.5 pl-10 pr-10 text-sm placeholder:text-muted-foreground focus:outline-none transition-colors duration-200"
          />
          {searchQuery && (
            <button
              onClick={handleClearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 bg-muted-foreground/50 rounded-full flex items-center justify-center"
            >
              <span className="text-background text-xs font-bold">✕</span>
            </button>
          )}
        </div>
      </div>

      {/* Search dropdown (results or recent) */}
      {(isSearching || showRecent) && (
        <div className="absolute top-14 left-0 right-0 bg-background z-30 border-b border-border max-h-[70vh] overflow-y-auto">
          {isSearching ? (
            <>
              {renderTabs()}
              {renderActiveTab()}
            </>
          ) : (
            renderRecent()
          )}
        </div>
      )}

      {/* Topic channels + Explore Grid - only when not searching */}
      {!isSearching && !showRecent && (
        <>
          {renderTopicChannels()}
          <ExploreGrid />
        </>
      )}
    </div>
  );
};

export default Explore;
