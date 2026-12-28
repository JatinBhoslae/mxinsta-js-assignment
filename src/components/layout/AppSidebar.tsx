import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Search, X, LogOut, ShieldAlert, Wallet as WalletIcon, DollarSign, LifeBuoy, Sun, Moon, Monitor, Menu as MenuIcon, Settings, Bookmark, Megaphone, BarChart3, Radio, Store, HandCoins } from 'lucide-react';
import {
  HomeIcon,
  SearchIcon,
  ReelsIcon,
  CreateIcon,
  HeartIcon,
  MessengerIcon,
  SaveIcon,
  BookmarkIcon,
  ShopIcon,
} from '@/components/icons/InstagramIcons';
import { useIsAdmin } from '@/hooks/useUserRole';
import { Avatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { useQuery } from '@tanstack/react-query';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarInput,
  useSidebar,
} from '@/components/ui/sidebar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/useDebounce';
import { useSearchProfiles } from '@/hooks/useProfile';
import { useNotifications } from '@/hooks/useNotifications';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * The custom InstagramIcons forward a `filled` prop and render it into `fill`;
 * lucide-react icons forward unknown props straight to the <svg> element, so
 * `<LucideIcon filled={false} />` emits `filled="false"` on the DOM node (React
 * warning + invalid SVG attribute). Only pass `filled` to icons that declare it.
 *
 * Compared by identity (not `.name`) so the check survives minification.
 */
type FilledCapableIcon = React.ComponentType<{ filled?: boolean; className?: string }>;

const FILLED_CAPABLE_ICONS = new Set<FilledCapableIcon>([
  HomeIcon,
  SearchIcon,
  ReelsIcon,
  HeartIcon,
  SaveIcon,
  BookmarkIcon,
  ShopIcon,
]);

function supportsFilled(icon: React.ComponentType<{ className?: string }>): boolean {
  return FILLED_CAPABLE_ICONS.has(icon as FilledCapableIcon);
}

const navItems = [
  { icon: HomeIcon, path: '/', label: 'Home' },
  { icon: SearchIcon, path: '/explore', label: 'Search' },
  { icon: ReelsIcon, path: '/reels', label: 'Reels' },
  { icon: MessengerIcon, path: '/messages', label: 'Messages' },
  { icon: HeartIcon, path: '/notifications', label: 'Notifications', badge: true },
  { icon: CreateIcon, path: '/create', label: 'Create' },
  { icon: Radio, path: '/live-rooms', label: 'Live' },
  { icon: Megaphone, path: '/channels', label: 'Channels' },
  { icon: Store, path: '/marketplace', label: 'Marketplace' },
  { icon: BarChart3, path: '/professional-dashboard', label: 'Professional dashboard' },
];

export const AppSidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuth();
  const { state } = useSidebar();
  const isCollapsed = state === 'collapsed';
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const debouncedSearch = useDebounce(searchQuery, 300);
  const { data: searchResults, isLoading: isSearching } = useSearchProfiles(debouncedSearch);
  const isAdmin = useIsAdmin();
  const { theme, setTheme } = useTheme();
  const { unreadCount } = useNotifications();

  const { data: profile } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await api
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .single();
      return data;
    },
    enabled: !!user?.id,
  });

  const isActive = (path: string) => location.pathname === path;
  const isProfileActive = location.pathname.startsWith('/profile');

  // Subtle shadow appears on the sidebar once the user scrolls the page
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleProfileClick = (userId: string) => {
    navigate(`/profile/${userId}`);
    setSearchQuery('');
    setIsSearchFocused(false);
  };

  const cycleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <Sidebar
      className={cn(
        'border-r border-border bg-background transition-shadow duration-300',
        scrolled && 'shadow-sm-premium'
      )}
      collapsible="icon"
    >
      <SidebarContent className="py-6">
        {/* Logo */}
        <div className={cn('px-6 pt-6 mb-6', isCollapsed && 'px-3 flex justify-center')}>
          <button
            onClick={() => navigate('/')}
            className="focus:outline-none"
            aria-label="MXInsta home"
          >
            {isCollapsed ? (
              <div className="w-10 h-10 flex items-center justify-center">
                <img src="/icon.png" alt="MXInsta" className="w-6 h-6 rounded-md" />
              </div>
            ) : (
              <span className="font-bold tracking-tight text-2xl text-foreground leading-none">
                MXInsta
              </span>
            )}
          </button>
        </div>

        {/* Search Bar */}
        {!isCollapsed && (
          <div className="px-4 mb-4 relative">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <SidebarInput
                placeholder="Search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
                className="input-premium pl-9 pr-8 h-9 text-sm"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 btn-press"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4 text-muted-foreground hover:text-foreground" />
                </button>
              )}
            </div>

            {/* Search Results Dropdown */}
            {isSearchFocused && searchQuery && (
              <div className="absolute left-4 right-4 top-full mt-1 bg-popover border border-border/60 rounded-lg shadow-lg-premium z-50 max-h-64 overflow-y-auto">
                {isSearching ? (
                  <div className="p-3 text-center text-muted-foreground text-sm">Searching...</div>
                ) : searchResults && searchResults.length > 0 ? (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => handleProfileClick(p.user_id)}
                      className="w-full flex items-center gap-3 p-3 hover:bg-secondary/50 transition-colors text-left"
                    >
                      <Avatar
                        src={p.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.username}`}
                        alt={p.username}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{p.username}</p>
                        <p className="text-xs text-muted-foreground truncate">{p.display_name}</p>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="p-3 text-center text-muted-foreground text-sm">No results found</div>
                )}
              </div>
            )}
          </div>
        )}

        <SidebarGroup className="flex-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1 px-2">
              {navItems.map(({ icon: Icon, path, label, badge }) => {
                const active = isActive(path);
                const button = (
                  <button
                    onClick={() => navigate(path)}
                    className={cn(
                      'btn-press w-full flex items-center gap-4 px-3 py-3 rounded-lg transition-colors duration-150',
                      active
                        ? 'font-bold text-foreground'
                        : 'text-foreground font-normal hover:bg-secondary/50'
                    )}
                  >
                    <span className="relative shrink-0">
                      {/* Only the custom InstagramIcons accept `filled`; passing it
                          to lucide icons (Megaphone, BarChart3) leaks `filled="false"`
                          onto the <svg>, which React warns about and the DOM ignores. */}
                      <Icon
                        {...(supportsFilled(Icon) ? { filled: active } : {})}
                        className="w-6 h-6"
                      />
                      {badge && unreadCount > 0 && (
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-destructive animate-pulse-dot" />
                      )}
                    </span>
                    {!isCollapsed && <span className="text-base">{label}</span>}
                  </button>
                );

                return (
                  <SidebarMenuItem key={path}>
                    {isCollapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{button}</TooltipTrigger>
                        <TooltipContent side="right">{label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      button
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Bottom section: Profile + More */}
        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1 px-2">
              {/* Profile */}
              {(() => {
                const active = isProfileActive;
                const button = (
                  <button
                    onClick={() => navigate('/profile')}
                    className={cn(
                      'btn-press w-full flex items-center gap-4 px-3 py-3 rounded-lg transition-colors duration-150',
                      active
                        ? 'font-bold text-foreground'
                        : 'text-foreground font-normal hover:bg-secondary/50'
                    )}
                  >
                    <span
                      className={cn(
                        'rounded-full shrink-0',
                        active ? 'ring-2 ring-foreground' : 'ring-1 ring-border'
                      )}
                    >
                      <Avatar
                        src={profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email}`}
                        alt="Profile"
                        size="sm"
                      />
                    </span>
                    {!isCollapsed && <span className="text-base">Profile</span>}
                  </button>
                );
                return (
                  <SidebarMenuItem>
                    {isCollapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{button}</TooltipTrigger>
                        <TooltipContent side="right">Profile</TooltipContent>
                      </Tooltip>
                    ) : (
                      button
                    )}
                  </SidebarMenuItem>
                );
              })()}

              {/* More menu */}
              <SidebarMenuItem>
                <Popover>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <PopoverTrigger asChild>
                        <button
                          className={cn(
                            'btn-press w-full flex items-center gap-4 px-3 py-3 rounded-lg transition-colors duration-150',
                            'text-foreground font-normal hover:bg-secondary/50'
                          )}
                        >
                          <MenuIcon className="w-6 h-6 shrink-0" />
                          {!isCollapsed && <span className="text-base">More</span>}
                        </button>
                      </PopoverTrigger>
                    </TooltipTrigger>
                    {isCollapsed && <TooltipContent side="right">More</TooltipContent>}
                  </Tooltip>
                  <PopoverContent
                    side="right"
                    align="start"
                    sideOffset={12}
                    className="w-60 p-1.5 rounded-lg border border-border/60 shadow-lg-premium"
                  >
                    <MoreMenuItem icon={ThemeIcon} label={`Appearance: ${theme}`} onClick={cycleTheme} />
                    <MoreMenuItem icon={Settings} label="Settings" onClick={() => navigate('/settings')} />
                    <MoreMenuItem icon={Bookmark} label="Saved" onClick={() => navigate('/saved')} />
                    <MoreMenuItem icon={WalletIcon} label="Wallet" onClick={() => navigate('/wallet')} />
                    <MoreMenuItem icon={HandCoins} label="Payouts" onClick={() => navigate('/payouts')} />
                    <MoreMenuItem icon={DollarSign} label="Monetization" onClick={() => navigate('/monetization')} />
                    <MoreMenuItem icon={LifeBuoy} label="Help centre" onClick={() => navigate('/help')} />
                    {isAdmin && (
                      <MoreMenuItem icon={ShieldAlert} label="Admin" onClick={() => navigate('/admin')} />
                    )}
                    <div className="my-1 h-px bg-border/60" />
                    <MoreMenuItem
                      icon={LogOut}
                      label="Log out"
                      onClick={async () => {
                        await signOut();
                        navigate('/auth');
                      }}
                      destructive
                    />
                  </PopoverContent>
                </Popover>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
};

/* ---------- More menu row ---------- */

const MoreMenuItem: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}> = ({ icon: Icon, label, onClick, destructive }) => (
  <button
    onClick={onClick}
    className={cn(
      'btn-press w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors duration-150',
      destructive
        ? 'text-destructive hover:bg-destructive/10'
        : 'text-foreground hover:bg-secondary/60'
    )}
  >
    <Icon className="w-5 h-5 shrink-0" />
    <span>{label}</span>
  </button>
);
