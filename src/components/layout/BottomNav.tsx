import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { HomeIcon, SearchIcon, ReelsIcon, HeartIcon } from '@/components/icons/InstagramIcons';
import { Megaphone, Radio } from 'lucide-react';
import { Avatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useNotifications } from '@/hooks/useNotifications';

export const BottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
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

  const navItems = [
    { icon: HomeIcon, path: '/', label: 'Home' },
    { icon: SearchIcon, path: '/explore', label: 'Explore' },
    { icon: ReelsIcon, path: '/reels', label: 'Reels' },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 glass-premium border-t border-border/50 z-50 pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center justify-around h-12 px-2">
        {navItems.map(({ icon: Icon, path, label }) => {
          const active = isActive(path);
          return (
            <button
              key={path}
              onClick={() => navigate(path)}
              className={cn(
                'btn-press flex items-center justify-center p-1 transition-colors duration-150',
                active ? 'text-foreground' : 'text-muted-foreground'
              )}
              aria-label={label}
            >
              <Icon filled={active} className="w-6 h-6" />
            </button>
          );
        })}

        {/* Channels */}
        <button
          onClick={() => navigate('/channels')}
          className={cn(
            'btn-press flex items-center justify-center p-1 transition-colors duration-150',
            isActive('/channels') ? 'text-foreground' : 'text-muted-foreground'
          )}
          aria-label="Channels"
        >
          <Megaphone className={cn('w-6 h-6', isActive('/channels') ? 'text-foreground' : 'text-muted-foreground')} strokeWidth={isActive('/channels') ? 2.5 : 2} />
        </button>

        {/* Live rooms */}
        <button
          onClick={() => navigate('/live-rooms')}
          className={cn(
            'btn-press flex items-center justify-center p-1 transition-colors duration-150',
            location.pathname.startsWith('/live-rooms') ? 'text-foreground' : 'text-muted-foreground'
          )}
          aria-label="Live rooms"
        >
          <Radio className={cn('w-6 h-6', location.pathname.startsWith('/live-rooms') ? 'text-foreground' : 'text-muted-foreground')} strokeWidth={location.pathname.startsWith('/live-rooms') ? 2.5 : 2} />
        </button>

        {/* Notifications */}
        <button
          onClick={() => navigate('/notifications')}
          className={cn(
            'btn-press relative flex items-center justify-center p-1 transition-colors duration-150',
            isActive('/notifications') ? 'text-foreground' : 'text-muted-foreground'
          )}
          aria-label="Notifications"
        >
          <HeartIcon filled={isActive('/notifications')} className="w-6 h-6" />
          {unreadCount > 0 && (
            <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-destructive animate-pulse-dot" />
          )}
        </button>

        {/* Profile */}
        <button
          onClick={() => navigate('/profile')}
          className="btn-press flex items-center justify-center p-1 transition-colors duration-200"
          aria-label="Profile"
        >
          <div
            className={cn(
              'rounded-full',
              isProfileActive ? 'ring-2 ring-foreground' : 'ring-1 ring-border'
            )}
          >
            <Avatar
              src={profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email}`}
              alt="Profile"
              size="xs"
            />
          </div>
        </button>
      </div>
    </nav>
  );
};
