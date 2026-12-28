import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useEventTracking } from "@/hooks/useEventTracking";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AppLayout } from "@/components/layout/AppLayout";
import { NativeShell } from "@/native/NativeShell";
import Index from "./pages/Index";
import Explore from "./pages/Explore";
import Reels from "./pages/Reels";
import Profile from "./pages/Profile";
import Create from "./pages/Create";
import Messages from "./pages/Messages";
import Notifications from "./pages/Notifications";
import BroadcastChannels from "./pages/BroadcastChannels";
import ProfessionalDashboard from "./pages/ProfessionalDashboard";
import Auth from "./pages/Auth";
import AccountSettings from "./pages/AccountSettings";
import EditProfile from "./pages/EditProfile";
import Analytics from "./pages/Analytics";
import Admin from "./pages/Admin";
import Wallet from "./pages/Wallet";
import Payouts from "./pages/Payouts";
import Monetization from "./pages/Monetization";
import NotFound from "./pages/NotFound";
import GoLive from "./pages/GoLive";
import LiveViewer from "./pages/LiveViewer";
import HelpCenter from "./pages/HelpCenter";
import HashtagPage from "./pages/HashtagPage";
import PostDetail from "./pages/PostDetail";
import LiveRooms from "./pages/LiveRooms";
import LiveRoomViewer from "./pages/LiveRoomViewer";
import CreatorMarketplace from "./pages/CreatorMarketplace";


const queryClient = new QueryClient();

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  useEventTracking(); // behavioral event pipeline: app_open + screen_view

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 bg-primary/20 [mask:radial-gradient(circle,transparent_45%,black_46%)]"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <>{children}</>;
};

const AppRoutes = () => {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/auth" element={<Auth />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout maxWidth="wide">
              <Index />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/explore"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Explore />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/explore/tags/:tag"
        element={
          <ProtectedRoute>
            <AppLayout>
              <HashtagPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      {/* Alias used throughout the app (Explore, HashtagPage links, captions) */}
      <Route
        path="/hashtag/:tag"
        element={
          <ProtectedRoute>
            <AppLayout>
              <HashtagPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/post/:id"
        element={
          <ProtectedRoute>
            <AppLayout>
              <PostDetail />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reels"
        element={
          <ProtectedRoute>
            <AppLayout fullBleed>
              <Reels />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Profile />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile/:userId"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Profile />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/create"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Create />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/messages"
        element={
          <ProtectedRoute>
            <AppLayout maxWidth="wide">
              <Messages />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Notifications />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <AppLayout>
              <AccountSettings />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings/edit-profile"
        element={
          <ProtectedRoute>
            <AppLayout>
              <EditProfile />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/accounts/edit"
        element={
          <ProtectedRoute>
            <AppLayout>
              <EditProfile />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Analytics />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Admin />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/wallet"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Wallet />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/payouts"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Payouts />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/monetization"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Monetization />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/live/new"
        element={
          <ProtectedRoute>
            <AppLayout>
              <GoLive />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/help"
        element={
          <ProtectedRoute>
            <AppLayout>
              <HelpCenter />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/live-rooms"
        element={
          <ProtectedRoute>
            <AppLayout>
              <LiveRooms />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/live-rooms/:id"
        element={
          <ProtectedRoute>
            <LiveRoomViewer />
          </ProtectedRoute>
        }
      />
      <Route
        path="/channels"
        element={
          <ProtectedRoute>
            <AppLayout>
              <BroadcastChannels />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/professional-dashboard"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ProfessionalDashboard />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/marketplace"
        element={
          <ProtectedRoute>
            <AppLayout>
              <CreatorMarketplace />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/live/:id"


        element={
          <ProtectedRoute>
            <LiveViewer />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <NativeShell>
          <BrowserRouter>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </BrowserRouter>
        </NativeShell>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
