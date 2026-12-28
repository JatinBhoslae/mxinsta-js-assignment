import React from 'react';
import { useLocation } from 'react-router-dom';
import { useIsMobile } from '@/hooks/use-mobile';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar';
import { AdminSidebar } from './AdminSidebar';
import { BottomNav } from './BottomNav';
import { usePresenceTracker } from '@/hooks/usePresence';
import { cn } from '@/lib/utils';

interface AppLayoutProps {
  children: React.ReactNode;
  showNav?: boolean;
  /**
   * Immersive routes (Reels) fill the viewport edge to edge: the page owns
   * all padding and scrolling, and the content column is not constrained.
   */
  fullBleed?: boolean;
  /**
   * Content column for regular routes.
   * - `default`: Instagram's 935px content column with page padding
   * - `wide`: full width, no padding (Explore grid, Messages two-pane, Admin)
   */
  maxWidth?: 'default' | 'wide';
}

// Routes where IG collapses the sidebar to icon-only mode
const COLLAPSED_ROUTES = ['/explore', '/messages', '/notifications'];

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  showNav = true,
  fullBleed = false,
  maxWidth = 'default',
}) => {
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const shouldCollapse = COLLAPSED_ROUTES.some((r) => pathname.startsWith(r));
  const isAdminRoute = pathname.startsWith('/admin');
  usePresenceTracker();

  if (isMobile) {
    if (fullBleed) {
      return (
        <div className="noise-overlay flex h-svh flex-col overflow-hidden bg-black">
          {/* Reserve exactly the fixed BottomNav's height (h-12 + 1px border) */}
          <div className="min-h-0 flex-1 pb-[calc(3rem+1px)]">{children}</div>
          {showNav && !isAdminRoute && <BottomNav />}
        </div>
      );
    }
    return (
      <div className="noise-overlay min-h-screen bg-background pb-14">
        <div key={pathname} className="page-enter pt-2">
          {children}
        </div>
        {showNav && !isAdminRoute && <BottomNav />}
      </div>
    );
  }

  return (
    <SidebarProvider
      key={isAdminRoute ? 'admin' : shouldCollapse ? 'c' : 'e'}
      defaultOpen={isAdminRoute ? true : !shouldCollapse}
    >
      <div
        className={cn(
          'noise-overlay flex w-full bg-background',
          fullBleed ? 'h-svh overflow-hidden' : 'min-h-svh'
        )}
      >
        {showNav && (isAdminRoute ? <AdminSidebar /> : <AppSidebar />)}
        <main className={cn('min-w-0 flex-1', fullBleed && 'h-svh overflow-hidden')}>
          {fullBleed ? (
            <div key={pathname} className="h-full w-full">
              {children}
            </div>
          ) : (
            <div
              className={cn(
                'mx-auto w-full',
                // Pages own their own horizontal padding, so the column is
                // exactly Instagram's 935px content width with no double gutters.
                maxWidth === 'wide' || isAdminRoute ? 'max-w-none' : 'max-w-[935px]'
              )}
            >
              <div key={pathname} className="page-enter">
                {children}
              </div>
            </div>
          )}
        </main>
      </div>
    </SidebarProvider>
  );
};
