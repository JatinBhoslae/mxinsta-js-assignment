import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard, Users, ShieldCheck, FileText, Flag, Radio, ShoppingBag,
  Megaphone, DollarSign, ScrollText, Settings2, ArrowLeft, LogOut, ShieldAlert,
  BadgeCheck, CreditCard, LifeBuoy, Sparkles, RadioTower, Activity, Store, Wallet,
} from 'lucide-react';

import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminInsights, useAdminVerification, useAdminSupport } from '@/hooks/useAdmin';
import { LiveDot } from '@/components/admin/AdminWidgets';

export const ADMIN_SECTIONS: { group: string; items: { tab: string; label: string; icon: React.ElementType }[] }[] = [
  {
    group: 'Insights',
    items: [
      { tab: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { tab: 'revenue', label: 'Revenue', icon: DollarSign },
      { tab: 'events', label: 'Events', icon: Activity },
    ],
  },
  {
    group: 'People',
    items: [
      { tab: 'users', label: 'Users', icon: Users },
      { tab: 'verification', label: 'Verification', icon: BadgeCheck },
      { tab: 'staff', label: 'Staff & roles', icon: ShieldCheck },
    ],
  },
  {
    group: 'Moderation',
    items: [
      { tab: 'content', label: 'Content', icon: FileText },
      { tab: 'reports', label: 'Reports', icon: Flag },
      { tab: 'live', label: 'Live streams', icon: Radio },
      { tab: 'live-rooms', label: 'Live rooms', icon: RadioTower },
    ],
  },
  {
    group: 'Business',
    items: [
      { tab: 'commerce', label: 'Commerce', icon: ShoppingBag },
      { tab: 'plans', label: 'Plans & badges', icon: CreditCard },
      { tab: 'promotions', label: 'Ads & promos', icon: Megaphone },
      { tab: 'marketplace', label: 'Marketplace', icon: Store },
      { tab: 'payments', label: 'Payments', icon: Wallet },
    ],
  },
  {
    group: 'Community',
    items: [
      { tab: 'engagement', label: 'Tags & reposts', icon: Sparkles },
      { tab: 'support', label: 'Support & help', icon: LifeBuoy },
    ],
  },
  {

    group: 'Platform',
    items: [
      { tab: 'audit', label: 'Audit log', icon: ScrollText },
      { tab: 'system', label: 'System', icon: Settings2 },
    ],
  },
];

export const AdminSidebar: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('tab') ?? 'overview';
  const { state } = useSidebar();
  const isCollapsed = state === 'collapsed';
  const { signOut } = useAuth();
  const { data: ins } = useAdminInsights();
  const { data: verif } = useAdminVerification();
  const { data: support } = useAdminSupport();

  const badgeFor = (tab: string) => {
    if (tab === 'reports' && (ins?.counts.pendingReports ?? 0) > 0) return String(ins?.counts.pendingReports);
    if (tab === 'live' && (ins?.counts.liveNow ?? 0) > 0) return String(ins?.counts.liveNow);
    if (tab === 'verification' && (verif?.counts?.pending ?? 0) > 0) return String(verif?.counts.pending);
    if (tab === 'support' && (support?.counts?.open ?? 0) > 0) return String(support?.counts.open);
    return null;

  };

  return (
    <Sidebar className={cn('border-r border-border bg-sidebar', isCollapsed ? 'w-[72px]' : 'w-[245px]')} collapsible="icon">
      <SidebarContent className="py-5">
        <div className={cn('px-4 mb-5', isCollapsed && 'px-3')}>
          <button onClick={() => navigate('/admin')} className="flex items-center gap-2 focus:outline-none">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            {!isCollapsed && (
              <div className="text-left">
                <p className="text-sm font-semibold leading-tight">Admin console</p>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5"><LiveDot /> MXInsta</p>
              </div>
            )}
          </button>
        </div>

        {ADMIN_SECTIONS.map((section) => (
          <SidebarGroup key={section.group}>
            {!isCollapsed && <SidebarGroupLabel className="text-[10px] uppercase tracking-wider">{section.group}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map(({ tab, label, icon: Icon }) => {
                  const isActive = active === tab;
                  const badge = badgeFor(tab);
                  return (
                    <SidebarMenuItem key={tab}>
                      <SidebarMenuButton
                        onClick={() => navigate(`/admin?tab=${tab}`)}
                        tooltip={label}
                        className={cn(
                          'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 hover:bg-sidebar-accent hover:translate-x-0.5',
                          isActive && 'bg-sidebar-accent font-semibold'
                        )}
                      >
                        <Icon className={cn('w-5 h-5 shrink-0 transition-colors', isActive && 'text-primary')} />
                        {!isCollapsed && <span className="flex-1 text-left text-sm">{label}</span>}
                        {!isCollapsed && badge && (
                          <Badge variant="destructive" className="h-5 px-1.5 text-[10px] animate-fade-in">{badge}</Badge>
                        )}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton onClick={() => navigate('/')} tooltip="Back to app" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-sidebar-accent transition-all">
                  <ArrowLeft className="w-5 h-5" />
                  {!isCollapsed && <span className="text-sm">Back to app</span>}
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={async () => { await signOut(); navigate('/auth'); }}
                  tooltip="Log out"
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-sidebar-accent transition-all text-destructive"
                >
                  <LogOut className="w-5 h-5" />
                  {!isCollapsed && <span className="text-sm">Log out</span>}
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
};
