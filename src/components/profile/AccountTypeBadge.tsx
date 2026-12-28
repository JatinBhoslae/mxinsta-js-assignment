import React from 'react';
import { cn } from '@/lib/utils';

interface AccountTypeBadgeProps {
  type: 'personal' | 'creator' | 'business';
  showPersonal?: boolean;
  className?: string;
}

const badgeStyles: Record<string, string> = {
  personal: 'bg-muted text-muted-foreground',
  creator: 'bg-purple-500/10 text-purple-600',
  business: 'bg-blue-500/10 text-blue-600',
};

const badgeLabels: Record<string, string> = {
  personal: 'Personal',
  creator: 'Creator',
  business: 'Business',
};

export const AccountTypeBadge: React.FC<AccountTypeBadgeProps> = ({
  type,
  showPersonal = false,
  className,
}) => {
  // Don't show badge for personal accounts unless explicitly requested
  if (type === 'personal' && !showPersonal) return null;

  return (
    <span
      className={cn(
        'inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded',
        badgeStyles[type],
        className
      )}
    >
      {badgeLabels[type]}
    </span>
  );
};
