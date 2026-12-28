import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeftIcon } from '@/components/icons/InstagramIcons';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  /** Show a back chevron that pops history (hidden on the root of a tab). */
  back?: boolean;
  /** Custom back handler; defaults to history.back(). */
  onBack?: () => void;
  /** Right-hand slot, usually a single text button or icon button. */
  action?: React.ReactNode;
  /** Optional leading icon rendered beside the title. */
  icon?: React.ReactNode;
  /** Optional one-line subtitle under the title. */
  subtitle?: string;
  sticky?: boolean;
  className?: string;
}

/**
 * The one header used by every non-immersive page, so titles line up with
 * the content column and the sticky/blur treatment is identical everywhere.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  back = false,
  onBack,
  action,
  icon,
  subtitle,
  sticky = true,
  className,
}) => {
  const navigate = useNavigate();

  return (
    <header
      className={cn(
        'z-40 border-b border-border bg-background',
        sticky && 'sticky top-0',
        className
      )}
    >
      <div className="flex min-h-[53px] items-center gap-3 px-4 py-2.5">
        {back && (
          <button
            onClick={() => (onBack ? onBack() : navigate(-1))}
            className="-ml-1 p-1 btn-press"
            aria-label="Back"
          >
            <ChevronLeftIcon className="h-6 w-6" />
          </button>
        )}
        {icon && <span className="shrink-0 text-foreground">{icon}</span>}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold leading-tight">{title}</h1>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
    </header>
  );
};
