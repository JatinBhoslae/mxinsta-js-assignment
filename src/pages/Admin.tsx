import React from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin, useUserRoles } from '@/hooks/useUserRole';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ShieldAlert, RefreshCw } from 'lucide-react';
import { OverviewPanel } from '@/components/admin/OverviewPanel';
import { UsersPanel } from '@/components/admin/UsersPanel';
import { StaffPanel } from '@/components/admin/StaffPanel';
import { CommercePanel } from '@/components/admin/CommercePanel';
import { PromotionsPanel } from '@/components/admin/PromotionsPanel';
import { RevenuePanel } from '@/components/admin/RevenuePanel';
import { LivePanel } from '@/components/admin/LivePanel';
import { LiveRoomsPanel } from '@/components/admin/LiveRoomsPanel';
import { AuditPanel } from '@/components/admin/AuditPanel';
import { SystemPanel } from '@/components/admin/SystemPanel';
import { ModerationPanel } from '@/components/admin/ModerationPanel';
import { ContentPanel } from '@/components/admin/ContentPanel';
import { VerificationPanel } from '@/components/admin/VerificationPanel';
import { PlansPanel } from '@/components/admin/PlansPanel';
import { SupportPanel } from '@/components/admin/SupportPanel';
import { EngagementPanel } from '@/components/admin/EngagementPanel';
import { EventsPanel } from '@/components/admin/EventsPanel';
import { MarketplacePanel } from '@/components/admin/MarketplacePanel';
import { PaymentsPanel } from '@/components/admin/PaymentsPanel';
import { ADMIN_SECTIONS } from '@/components/layout/AdminSidebar';


const Admin: React.FC = () => {
  const { user, loading } = useAuth();
  const { isLoading: rolesLoading } = useUserRoles();
  const isAdmin = useIsAdmin();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'overview';
  const setTab = (t: string) => setSearchParams((p) => { p.set('tab', t); return p; });

  if (loading || rolesLoading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center">
        <ShieldAlert className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
        <h1 className="text-xl font-semibold mb-2">Admins only</h1>
        <p className="text-sm text-muted-foreground">You don't have permission to access this page.</p>
      </div>
    );
  }

  const currentSection =
    ADMIN_SECTIONS.flatMap((s) => s.items).find((it) => it.tab === tab) ?? { label: 'Dashboard', icon: ShieldAlert };


  return (
    <div className="max-w-[1400px] mx-auto p-4 md:p-6">
      {/* Console header */}
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <currentSection.icon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold leading-tight">{currentSection.label}</h1>
            <p className="text-xs text-muted-foreground">Admin console · full platform control</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="capitalize">{tab}</Badge>
          <Button size="sm" variant="outline" onClick={() => queryClient.invalidateQueries()}>
            <RefreshCw className="w-4 h-4 mr-2" /> Refresh
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        {/* Mobile / narrow tab strip — desktop navigates via the admin sidebar */}
        <div className="overflow-x-auto md:hidden">
          <TabsList className="w-max">
            {ADMIN_SECTIONS.flatMap((s) => s.items).map((it) => (
              <TabsTrigger key={it.tab} value={it.tab} className="capitalize">{it.label}</TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="revenue" className="mt-4"><RevenuePanel /></TabsContent>

        <TabsContent value="overview" className="mt-4"><OverviewPanel /></TabsContent>
        <TabsContent value="users" className="mt-4"><UsersPanel /></TabsContent>
        <TabsContent value="staff" className="mt-4"><StaffPanel /></TabsContent>
        <TabsContent value="commerce" className="mt-4"><CommercePanel /></TabsContent>
        <TabsContent value="promotions" className="mt-4"><PromotionsPanel /></TabsContent>
        <TabsContent value="live" className="mt-4"><LivePanel /></TabsContent>
        <TabsContent value="live-rooms" className="mt-4"><LiveRoomsPanel /></TabsContent>
        <TabsContent value="audit" className="mt-4"><AuditPanel /></TabsContent>

        <TabsContent value="reports" className="mt-4"><ModerationPanel /></TabsContent>
        <TabsContent value="content" className="mt-4"><ContentPanel /></TabsContent>
        <TabsContent value="system" className="mt-4"><SystemPanel /></TabsContent>
        <TabsContent value="verification" className="mt-4"><VerificationPanel /></TabsContent>
        <TabsContent value="plans" className="mt-4"><PlansPanel /></TabsContent>
        <TabsContent value="support" className="mt-4"><SupportPanel /></TabsContent>
        <TabsContent value="engagement" className="mt-4"><EngagementPanel /></TabsContent>
        <TabsContent value="events" className="mt-4"><EventsPanel /></TabsContent>
        <TabsContent value="marketplace" className="mt-4"><MarketplacePanel /></TabsContent>
        <TabsContent value="payments" className="mt-4"><PaymentsPanel /></TabsContent>


      </Tabs>
    </div>

  );
};

export default Admin;
