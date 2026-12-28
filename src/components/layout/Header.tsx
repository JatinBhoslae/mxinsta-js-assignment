import React from 'react';
import { useNavigate } from 'react-router-dom';
import { HeartIcon, MessengerIcon } from '@/components/icons/InstagramIcons';
import { cn } from '@/lib/utils';
import { useNotifications } from '@/hooks/useNotifications';
import { useTheme } from '@/contexts/ThemeContext';
import { Sun, Moon, Monitor } from 'lucide-react';

interface HeaderProps {
  title?: string;
  showLogo?: boolean;
  showActions?: boolean;
  className?: string;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  showLogo = true,
  showActions = true,
  className,
}) => {
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();
  const { resolved, setTheme, theme } = useTheme();

  const cycleTheme = () => {
    if (theme === 'light') setTheme('dark');
    else if (theme === 'dark') setTheme('system');
    else setTheme('light');
  };

  const ThemeIcon = resolved === 'dark' ? Moon : theme === 'system' ? Monitor : Sun;

  return (
    <header
      className={cn(
        'glass-premium sticky top-0 z-40 border-b border-border/50',
        className
      )}
    >
      <div className="flex items-center justify-between px-4 py-3">
        {showLogo ? (
          <button onClick={() => navigate('/')} className="focus:outline-none btn-press">
            <span className="font-bold tracking-tight text-2xl text-foreground leading-none">
              MXInsta
            </span>
          </button>
        ) : title ? (
          <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        ) : (
          <div />
        )}

        {showActions && (
          <div className="flex items-center gap-5">
            <button
              onClick={cycleTheme}
              className="btn-press hover:opacity-60 transition-opacity"
              aria-label="Toggle theme"
              title={`Theme: ${theme}`}
            >
              <ThemeIcon className="w-6 h-6" />
            </button>
            <button
              onClick={() => navigate('/notifications')}
              className="relative btn-press hover:opacity-60 transition-opacity"
              aria-label="Notifications"
            >
              <HeartIcon className="w-6 h-6" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-destructive animate-pulse-dot" />
              )}
            </button>
            <button
              onClick={() => navigate('/messages')}
              className="relative btn-press hover:opacity-60 transition-opacity"
              aria-label="Messages"
            >
              <MessengerIcon className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
;
