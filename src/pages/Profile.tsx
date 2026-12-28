import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useCurrentUserProfile, useUpdateProfile } from '@/hooks/useProfile';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { useQuery } from '@tanstack/react-query';
import { SettingsIcon, PlusIcon, GridIcon, ReelsIcon, BookmarkIcon, ShopIcon, TaggedIcon } from '@/components/icons/InstagramIcons';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { LogOut, Camera, Lock, ArrowLeft, Repeat2, FileEdit, Archive, Users, MessageSquarePlus, Heart, MessageCircle, Pin, MoreHorizontal } from 'lucide-react';
import { useUserReposts } from '@/hooks/useReposts';
import { useMyNote, useCreateNote, useDeleteNote } from '@/hooks/useNotes';
import { useCloseFriends } from '@/hooks/useGroupChat';

import { AccountTypeBadge } from '@/components/profile/AccountTypeBadge';
import { InsightsPanel } from '@/components/profile/InsightsPanel';
import { FollowRequestsPanel } from '@/components/profile/FollowRequestsPanel';
import { StoryHighlights } from '@/components/profile/StoryHighlights';
import FollowButton from '@/components/profile/FollowButton';
import { FundraiserCard } from '@/components/profile/FundraiserCard';
import { useFundraisers, useCreateFundraiser } from '@/hooks/useFundraisers';
import { ShopTab } from '@/components/shop/ShopTab';
import { ReportDialog } from '@/components/admin/ReportDialog';
import { signStorageUrls, createSignedStorageUrl } from '@/lib/storageMedia';
import { PostCard } from '@/components/feed/PostCard';
import { StoryViewer } from '@/components/stories/StoryViewer';
import { GroupedStories, StoryWithProfile } from '@/hooks/useStories';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollections, useCollectionItems } from '@/hooks/useCollections';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useRestrictedAccounts, useRestrictUser, useUnrestrictUser } from '@/hooks/useFeatures';
import FollowListModal from '@/components/profile/FollowListModal';
import { useFollowStatus } from '@/hooks/useFollows';
import { useFollowRequestStatus } from '@/hooks/useFollowRequests';
import { Plus } from 'lucide-react';

const Profile = () => {
  const navigate = useNavigate();
  const { userId } = useParams<{ userId: string }>();
  const { user, signOut } = useAuth();
  const { data: currentUserProfile, isLoading: currentUserLoading } = useCurrentUserProfile();
  
  // Determine if viewing own profile or another user's profile
  const isOwnProfile = !userId || userId === user?.id;
  const profileUserId = isOwnProfile ? user?.id : userId;

  // Fetch the profile being viewed (for other users)
  const { data: viewedProfile, isLoading: viewedProfileLoading } = useQuery({
    queryKey: ['profile', profileUserId],
    queryFn: async () => {
      if (!profileUserId) return null;
      const { data, error } = await api
        .from('profiles')
        .select('id, user_id, username, display_name, avatar_url, bio, is_verified, is_private, account_type, creator_category, business_category, posts_count, followers_count, following_count, website_url, pronouns, bio_links, activity_status_enabled, created_at, updated_at')
        .eq('user_id', profileUserId)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!profileUserId && !isOwnProfile,
  });

  const profile = isOwnProfile ? currentUserProfile : viewedProfile;
  const isLoading = isOwnProfile ? currentUserLoading : viewedProfileLoading;
  const updateProfile = useUpdateProfile();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'posts' | 'reels' | 'saved' | 'shop' | 'reposts' | 'drafts' | 'archived' | 'tagged'>('posts');
  const { data: reposts } = useUserReposts(profileUserId);

  // Notes (own profile only)
  const { data: myNote } = useMyNote();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const [showNoteDialog, setShowNoteDialog] = useState(false);
  const [noteText, setNoteText] = useState('');

  // Close Friends (own profile only)
  const { friends: closeFriends } = useCloseFriends();
  const [showCloseFriendsDialog, setShowCloseFriendsDialog] = useState(false);

  // Restrict (other users' profiles only)
  const { data: restrictedAccounts } = useRestrictedAccounts();
  const restrictUser = useRestrictUser();
  const unrestrictUser = useUnrestrictUser();
  const isRestricted = !!profileUserId && (restrictedAccounts || []).some((acc) => acc.user_id === profileUserId);

  // Report user dialog (item #10)
  const [reportUserOpen, setReportUserOpen] = useState(false);

  // Followers / Following list modal
  const [followListType, setFollowListType] = useState<'followers' | 'following' | null>(null);

  const handleToggleRestrict = async () => {
    if (!profileUserId) return;
    try {
      if (isRestricted) {
        await unrestrictUser.mutateAsync(profileUserId);
        toast({ title: 'Account unrestricted' });
      } else {
        await restrictUser.mutateAsync(profileUserId);
        toast({ title: 'Account restricted' });
      }
    } catch (error: any) {
      toast({ title: 'Error', description: error.message || 'Failed to update restricted status', variant: 'destructive' });
    }
  };

  // Fundraisers
  const { data: fundraisers = [] } = useFundraisers(profileUserId);
  const createFundraiser = useCreateFundraiser();
  const [showFundraiserDialog, setShowFundraiserDialog] = useState(false);
  const [fundraiserForm, setFundraiserForm] = useState({
    title: '',
    description: '',
    goal_amount: '',
    currency: 'USD',
    deadline: '',
  });

  // Collections (own profile only)
  const { collections, createCollection, isCreating: isCreatingCollection } = useCollections();
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [showCreateCollectionDialog, setShowCreateCollectionDialog] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const { items: collectionItems } = useCollectionItems(selectedCollectionId || '');

  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  // Archive story viewer
  const [archiveStoryViewerOpen, setArchiveStoryViewerOpen] = useState(false);
  const [archivedStoryGroups, setArchivedStoryGroups] = useState<GroupedStories[]>([]);

  const avatarInputRef = React.useRef<HTMLInputElement>(null);

  /** Safely parse bio_links which could be a string, array, or null. */
  const parseBioLinks = (raw: any): { url: string; label: string }[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw as { url: string; label: string }[];
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as { url: string; label: string }[];
      } catch {
        return [];
      }
    }
    return [];
  };

  /** Parsed bio_links for display. */
  const profileLinks = parseBioLinks(profile?.bio_links);

  /** Share this profile: copy the profile URL to clipboard. */
  const handleShareProfile = async () => {
    if (!profileUserId) return;
    const url = `${window.location.origin}/profile/${profileUserId}`;
    try {
      if (navigator.share) {
        await navigator.share({ url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Profile link copied to clipboard' });
    } catch {
      // User cancelled the share sheet or clipboard failed
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: 'Profile link copied to clipboard' });
      } catch {
        toast({ title: 'Couldn\'t share profile', variant: 'destructive' });
      }
    }
  };

  /** Start (or resume) a DM with the profile being viewed, then open it. */
  const handleMessageUser = async () => {
    if (!profileUserId || !user?.id) return;
    try {
      const { data: conversationId, error } = await (api as any).rpc(
        'create_conversation_with_participant',
        { other_user_id: profileUserId },
      );
      if (error) throw error;
      if (conversationId) {
        navigate(`/messages?conversation=${conversationId}`);
      } else {
        navigate('/messages');
      }
    } catch {
      // RPC unavailable: fall back to the messages list
      navigate('/messages');
    }
  };

  const handleAvatarClick = () => {
    avatarInputRef.current?.click();
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    setAvatarUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await api.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = api.storage
        .from('avatars')
        .getPublicUrl(fileName);

      await updateProfile.mutateAsync({ avatar_url: publicUrl });

      toast({
        title: 'Success',
        description: 'Profile photo updated!',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to upload photo',
        variant: 'destructive',
      });
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  // Follow status for gating private accounts (other profiles only)
  const { data: isFollowingProfile } = useFollowStatus(isOwnProfile ? undefined : profileUserId);
  const { data: hasPendingFollowRequest } = useFollowRequestStatus(isOwnProfile ? undefined : profileUserId);
  const canViewPrivateContent = isOwnProfile || isFollowingProfile === true;

  // Fetch user's posts (published only)
  const { data: userPosts, isLoading: postsLoading } = useQuery({
    queryKey: ['posts', profileUserId],
    queryFn: async () => {
      if (!profileUserId) return [];
      const { data } = await api
        .from('posts')
        .select(`
          *,
          post_images(*)
        `)
        .eq('user_id', profileUserId)
        .eq('status', 'published')
        .order('created_at', { ascending: false });
      return Promise.all((data || []).map(async post => ({
        ...post,
        post_images: await signStorageUrls('post-images', post.post_images || [], 'image_url'),
      })));
    },
    enabled: !!profileUserId,
  });

  // Fetch drafts (own profile only)
  const { data: draftPosts } = useQuery({
    queryKey: ['drafts', profileUserId],
    queryFn: async () => {
      if (!profileUserId || !isOwnProfile) return [];
      const { data } = await api
        .from('posts')
        .select(`*, post_images(*)`)
        .eq('user_id', profileUserId)
        .eq('status', 'draft')
        .order('created_at', { ascending: false });
      return Promise.all((data || []).map(async post => ({
        ...post,
        post_images: await signStorageUrls('post-images', post.post_images || [], 'image_url'),
      })));
    },
    enabled: !!profileUserId && isOwnProfile,
  });

  // Fetch archived posts (own profile only)
  const { data: archivedPosts } = useQuery({
    queryKey: ['archived', profileUserId],
    queryFn: async () => {
      if (!profileUserId || !isOwnProfile) return [];
      const { data } = await api
        .from('posts')
        .select(`*, post_images(*)`)
        .eq('user_id', profileUserId)
        .eq('status', 'archived')
        .order('created_at', { ascending: false });
      return Promise.all((data || []).map(async post => ({
        ...post,
        post_images: await signStorageUrls('post-images', post.post_images || [], 'image_url'),
      })));
    },
    enabled: !!profileUserId && isOwnProfile,
  });

  // Fetch archived stories (own profile only) — Feature 3
  const { data: archivedStories } = useQuery({
    queryKey: ['archived-stories', profileUserId],
    queryFn: async () => {
      if (!profileUserId || !isOwnProfile) return [];
      try {
        const { data, error } = await api
          .from('stories')
          .select('*')
          .eq('user_id', profileUserId)
          .eq('is_archived', true)
          .order('created_at', { ascending: false });
        if (error) throw error;
        // Sign media URLs for display
        const rows = (data || []) as any[];
        return Promise.all(
          rows.map(async (s) => ({
            ...s,
            media_url: (await createSignedStorageUrl('stories', s.media_url)) || s.media_url,
          }))
        );
      } catch (err) {
        // is_archived column may not exist — fail gracefully
        return [];
      }
    },
    enabled: !!profileUserId && isOwnProfile,
  });

  // Fetch user's reels
  const { data: userReels } = useQuery({
    queryKey: ['reels', profileUserId],
    queryFn: async () => {
      if (!profileUserId) return [];
      const { data } = await api
        .from('reels')
        .select('*')
        .eq('user_id', profileUserId)
        .order('created_at', { ascending: false });
      return data || [];
    },
    enabled: !!profileUserId,
  });

  // Fetch saved posts (only for own profile)
  const { data: savedPosts } = useQuery({
    queryKey: ['saved', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await api
        .from('saves')
        .select(`
          *,
          posts:post_id(*, post_images(*))
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      return Promise.all((data || []).map(async (save: any) => ({
        ...save,
        posts: save.posts ? {
          ...save.posts,
          post_images: await signStorageUrls('post-images', save.posts.post_images || [], 'image_url'),
        } : save.posts,
      })));
    },
    enabled: !!user?.id && isOwnProfile,
  });

  // Fetch tagged posts (posts where the profile user is tagged)
  const { data: taggedPosts } = useQuery({
    queryKey: ['tagged-posts', profileUserId],
    queryFn: async () => {
      if (!profileUserId) return [];
      const { data } = await api
        .from('post_tags')
        .select('post_id, posts(*, post_images(*))')
        .eq('tagged_user_id', profileUserId);
      const rows = (data || []) as any[];
      const posts = rows
        .map((row) => row.posts)
        .filter((p) => p && p.status === 'published');
      return Promise.all(posts.map(async (post: any) => ({
        ...post,
        post_images: await signStorageUrls('post-images', post.post_images || [], 'image_url'),
      })));
    },
    enabled: !!profileUserId,
  });

  const formatCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const handleEditClick = () => {
    navigate('/settings/edit-profile');
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const handleOpenNoteDialog = () => {
    setNoteText(myNote?.content || '');
    setShowNoteDialog(true);
  };

  const handleSaveNote = async () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    try {
      await createNote.mutateAsync({ content: trimmed });
      setShowNoteDialog(false);
      toast({ title: 'Success', description: 'Note updated!' });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message || 'Failed to save note', variant: 'destructive' });
    }
  };

  const handleDeleteNote = async () => {
    try {
      await deleteNote.mutateAsync();
      setShowNoteDialog(false);
      toast({ title: 'Success', description: 'Note deleted' });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message || 'Failed to delete note', variant: 'destructive' });
    }
  };

  // Open the story viewer for archived stories (Feature 3)
  const handleOpenArchivedStories = () => {
    if (!archivedStories || archivedStories.length === 0 || !profile) return;
    const stories: StoryWithProfile[] = archivedStories.map((s: any) => ({
      ...s,
      profile: {
        username: profile.username || 'user',
        display_name: profile.display_name || 'User',
        avatar_url: profile.avatar_url || null,
        is_verified: (profile as any).is_verified ?? false,
      },
      hasViewed: true,
    }));
    const group: GroupedStories = {
      userId: profileUserId || '',
      username: profile.username || 'user',
      displayName: profile.display_name || 'User',
      avatarUrl: profile.avatar_url || null,
      isVerified: (profile as any).is_verified ?? false,
      stories,
      hasUnviewed: false,
      isOwn: true,
    };
    setArchivedStoryGroups([group]);
    setArchiveStoryViewerOpen(true);
  };

  const handleCreateFundraiser = async () => {
    const goal = parseFloat(fundraiserForm.goal_amount);
    if (!fundraiserForm.title.trim() || !goal || goal <= 0) {
      toast({ title: 'Error', description: 'Title and a valid goal amount are required.', variant: 'destructive' });
      return;
    }
    try {
      await createFundraiser.mutateAsync({
        title: fundraiserForm.title,
        description: fundraiserForm.description,
        goal_amount: goal,
        currency: fundraiserForm.currency,
        deadline: fundraiserForm.deadline ? new Date(fundraiserForm.deadline).toISOString() : null,
      });
      setShowFundraiserDialog(false);
      setFundraiserForm({ title: '', description: '', goal_amount: '', currency: 'USD', deadline: '' });
    } catch {
      /* error handled in mutation */
    }
  };

  const handleCreateCollection = async () => {
    const name = newCollectionName.trim();
    if (!name) return;
    try {
      await createCollection(name);
      setShowCreateCollectionDialog(false);
      setNewCollectionName('');
      toast({ title: 'Collection created', description: `"${name}" is ready for your saved posts.` });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message || 'Failed to create collection', variant: 'destructive' });
    }
  };

  // Sort posts so pinned posts appear first (pinned by created_at desc, then rest by created_at desc)
  const sortedUserPosts = React.useMemo(() => {
    if (!userPosts) return [];
    return [...userPosts].sort((a: any, b: any) => {
      const aPinned = a.is_pinned ? 1 : 0;
      const bPinned = b.is_pinned ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return 0; // preserve existing created_at order
    });
  }, [userPosts]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 bg-primary/20 [mask:radial-gradient(circle,transparent_45%,black_46%)]"></div>
      </div>
    );
  }

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile?.username || user?.email}`;

  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Mobile Header */}
      <header className="sticky top-0 bg-background z-40 border-b border-border md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            {!isOwnProfile && (
              <button onClick={() => navigate(-1)} className="mr-2">
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}
            <h1 className="text-xl font-semibold">{profile?.username || 'username'}</h1>
            {profile?.pronouns && (
              <span className="text-xs text-muted-foreground">{profile.pronouns}</span>
            )}
            {isOwnProfile && (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 16l-6-6h12z" />
              </svg>
            )}
          </div>
          {isOwnProfile && (
            <div className="flex items-center gap-4">
              <button onClick={() => navigate('/create')}>
                <PlusIcon className="w-6 h-6" />
              </button>
              <button onClick={() => navigate('/settings')} className="text-foreground">
                <SettingsIcon className="w-6 h-6" />
              </button>
              <button onClick={handleLogout} className="text-foreground">
                <LogOut className="w-6 h-6" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Profile Info — IG-style: large avatar + inline header on desktop */}
      <div className="mx-auto px-4 md:px-5 pt-4 md:pt-8">
        {/* Notes (own profile only) — small speech bubble above stats/bio */}
        {isOwnProfile && (
          <div className="mb-4 md:mb-6">
            {myNote && myNote.content ? (
              <button
                onClick={handleOpenNoteDialog}
                className="group inline-flex items-center gap-2 max-w-full rounded-2xl bg-muted px-4 py-2 text-sm hover:bg-muted/80 transition-colors duration-200"
              >
                <span className="font-semibold text-foreground/70 shrink-0">Your note</span>
                <span className="truncate text-foreground">{myNote.content}</span>
              </button>
            ) : (
              <button
                onClick={handleOpenNoteDialog}
                className="inline-flex items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors duration-200"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Add a note</span>
              </button>
            )}
          </div>
        )}
        {/* Profile header — 2-column grid on desktop, stacked on mobile */}
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-4 md:gap-12 mb-6 md:mb-8">
          {/* Avatar column */}
          <div className="relative shrink-0 flex items-start md:items-center justify-start md:justify-center md:pt-1">
            {isOwnProfile && (
              <input
                type="file"
                ref={avatarInputRef}
                onChange={handleAvatarChange}
                accept="image/*"
                className="hidden"
              />
            )}
            <div className="relative">
              <button
                type="button"
                onClick={isOwnProfile ? handleAvatarClick : undefined}
                disabled={avatarUploading}
                className="block rounded-full focus:outline-none disabled:cursor-default"
                aria-label={isOwnProfile ? 'Change profile photo' : profile?.username || 'User'}
              >
                <img
                  src={profile?.avatar_url || defaultAvatar}
                  alt={profile?.username || 'User'}
                  className="w-20 h-20 md:w-28 md:h-28 rounded-full object-cover bg-muted ring-2 ring-border"
                />
              </button>
              {isOwnProfile && (
                <button
                  onClick={handleAvatarClick}
                  disabled={avatarUploading}
                  className="absolute bottom-0 right-0 w-7 h-7 bg-primary rounded-full flex items-center justify-center border-2 border-background disabled:opacity-50 md:hidden"
                  aria-label="Change profile photo"
                >
                  {avatarUploading ? (
                    <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4 text-primary-foreground" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Info column */}
          <div className="flex-1 min-w-0">
            {/* Mobile: avatar + stats inline row */}
            <div className="flex items-center gap-4 md:hidden mb-3">
              {/* Stats inline beside avatar on mobile */}
              <div className="flex-1 flex items-center justify-around gap-4">
                <div className="flex flex-col items-center">
                  <span className="font-semibold text-lg tabular-nums leading-tight">{formatCount(profile?.posts_count || 0)}</span>
                  <span className="text-muted-foreground text-sm">posts</span>
                </div>
                <button
                  onClick={() => setFollowListType('followers')}
                  className="flex flex-col items-center"
                >
                  <span className="font-semibold text-lg tabular-nums leading-tight">{formatCount(profile?.followers_count || 0)}</span>
                  <span className="text-muted-foreground text-sm">followers</span>
                </button>
                <button
                  onClick={() => setFollowListType('following')}
                  className="flex flex-col items-center"
                >
                  <span className="font-semibold text-lg tabular-nums leading-tight">{formatCount(profile?.following_count || 0)}</span>
                  <span className="text-muted-foreground text-sm">following</span>
                </button>
              </div>
            </div>

            {/* Desktop username + actions row */}
            <div className="hidden md:flex md:items-center md:gap-4 mb-4 flex-wrap">
              <h1 className="text-xl font-light tracking-tight">{profile?.username || 'username'}</h1>
              {isOwnProfile ? (
                <>
                  <button
                    onClick={handleEditClick}
                    className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
                  >
                    Edit profile
                  </button>
                  <button
                    onClick={() => setActiveTab('archived')}
                    className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
                  >
                    View archive
                  </button>
                  <button
                    onClick={() => setShowCloseFriendsDialog(true)}
                    className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors inline-flex items-center gap-1.5"
                  >
                    <Users className="w-4 h-4" />
                    Close Friends
                  </button>
                  <button onClick={() => navigate('/settings')} className="ml-1 text-foreground hover:opacity-70 transition-opacity" aria-label="Settings">
                    <SettingsIcon className="w-6 h-6" />
                  </button>
                </>
              ) : (
                <>
                  <FollowButton targetUserId={profileUserId!} />
                  <button
                    onClick={handleMessageUser}
                    className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
                  >
                    Message
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-2.5 py-1.5 hover:bg-muted transition-colors" aria-label="Profile options">
                        <MoreHorizontal className="w-5 h-5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem onClick={handleToggleRestrict} disabled={restrictUser.isPending || unrestrictUser.isPending}>
                        {isRestricted ? 'Unrestrict' : 'Restrict'}
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onClick={() => setReportUserOpen(true)}>Report</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>

            {/* Desktop stats row */}
            <div className="hidden md:flex md:items-center md:gap-8 mb-4">
              <div>
                <span className="font-semibold text-lg tabular-nums">{formatCount(profile?.posts_count || 0)}</span>
                <span className="text-muted-foreground text-sm ml-1">posts</span>
              </div>
              <button onClick={() => setFollowListType('followers')}>
                <span className="font-semibold text-lg tabular-nums">{formatCount(profile?.followers_count || 0)}</span>
                <span className="text-muted-foreground text-sm ml-1">followers</span>
              </button>
              <button onClick={() => setFollowListType('following')}>
                <span className="font-semibold text-lg tabular-nums">{formatCount(profile?.following_count || 0)}</span>
                <span className="text-muted-foreground text-sm ml-1">following</span>
              </button>
            </div>

            {/* Name + pronouns + bio (desktop) */}
            <div className="hidden md:block">
              <div className="flex items-center gap-2 mb-0.5">
                <h2 className="font-semibold text-base">{profile?.display_name}</h2>
                <AccountTypeBadge type={profile?.account_type || 'personal'} />
                {profile?.is_private && <Lock className="w-3.5 h-3.5 text-muted-foreground" />}
              </div>
              {profile?.pronouns && (
                <p className="text-muted-foreground text-sm mb-0.5">{profile.pronouns}</p>
              )}
              {profile?.bio && (
                <p className="text-sm leading-relaxed max-w-prose text-balance whitespace-pre-line">{profile?.bio}</p>
              )}
              {profileLinks.length > 0 && (
                <div className="flex flex-col gap-0.5 mt-1">
                  {profileLinks.map((link, i) => (
                    <a
                      key={i}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary hover:underline underline"
                    >
                      {link.label || link.url}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Name + pronouns + bio (mobile) */}
        <div className="mb-4 md:hidden">
          <div className="flex items-center gap-2 mb-0.5">
            <h2 className="font-semibold text-base">{profile?.display_name}</h2>
            <AccountTypeBadge type={profile?.account_type || 'personal'} />
            {profile?.is_private && (
              <Lock className="w-3.5 h-3.5 text-muted-foreground" />
            )}
          </div>
          {profile?.pronouns && (
            <p className="text-muted-foreground text-sm mb-0.5">{profile.pronouns}</p>
          )}
          {profile?.bio && (
            <p className="text-sm leading-relaxed max-w-prose text-balance whitespace-pre-line">{profile?.bio}</p>
          )}
          {profileLinks.length > 0 && (
            <div className="flex flex-col gap-0.5 mt-1">
              {profileLinks.map((link, i) => (
                <a
                  key={i}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline underline"
                >
                  {link.label || link.url}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Action buttons (mobile only) */}
        <div className="md:hidden mb-2">
          {isOwnProfile ? (
            <div className="flex gap-2">
              <button
                onClick={handleEditClick}
                className="btn-press flex-1 bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
              >
                Edit profile
              </button>
              <button
                onClick={handleShareProfile}
                className="btn-press flex-1 bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
              >
                Share profile
              </button>
              <button
                onClick={() => setShowCloseFriendsDialog(true)}
                aria-label="Close Friends"
                className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-3 py-1.5 hover:bg-muted transition-colors"
              >
                <Users className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <FollowButton targetUserId={profileUserId!} />
              <button
                onClick={handleMessageUser}
                className="btn-press flex-1 bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors"
              >
                Message
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button aria-label="Profile options" className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-3 py-1.5 hover:bg-muted transition-colors">
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={handleToggleRestrict} disabled={restrictUser.isPending || unrestrictUser.isPending}>
                    {isRestricted ? 'Unrestrict' : 'Restrict'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {/* Fundraisers */}
        {(fundraisers.length > 0 || isOwnProfile) && (
          <div className="mb-6 md:mb-8 mt-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Heart className="w-4 h-4 text-primary" /> Fundraisers
              </h2>
              {isOwnProfile && (
                <button
                  onClick={() => setShowFundraiserDialog(true)}
                  className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-3 py-1.5 hover:bg-muted transition-colors inline-flex items-center gap-1.5"
                >
                  <PlusIcon className="w-4 h-4" />
                  Create
                </button>
              )}
            </div>
            {fundraisers.length > 0 ? (
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x">
                {fundraisers.map((fr) => (
                  <div key={fr.id} className="shrink-0 w-72 snap-start">
                    <FundraiserCard fundraiser={fr} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No active fundraisers.</p>
            )}
          </div>
        )}
      </div>

      <div className="mx-auto">
        {/* Story Highlights */}
        <StoryHighlights isOwn={isOwnProfile} userId={profileUserId} />

        {/* Follow Requests Panel for Private Accounts (only for own profile) */}
        {isOwnProfile && profile?.is_private && <FollowRequestsPanel />}

        {/* Insights Panel for Creator/Business (only for own profile) */}
        {isOwnProfile && (
          <InsightsPanel
            userId={user?.id || ''}
            postsCount={profile?.posts_count || 0}
            followersCount={profile?.followers_count || 0}
            accountType={profile?.account_type || 'personal'}
          />
        )}

        {/* Tabs */}
        <div className="flex border-t border-border">
          <button
            onClick={() => setActiveTab('posts')}
            className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
              activeTab === 'posts' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <GridIcon className="w-3 h-3" />
            <span>Posts</span>
          </button>
          <button
            onClick={() => setActiveTab('reels')}
            className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
              activeTab === 'reels' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <ReelsIcon className="w-3 h-3" />
            <span>Reels</span>
          </button>
          <button
            onClick={() => setActiveTab('reposts')}
            className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
              activeTab === 'reposts' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Repeat2 className="w-3 h-3" />
            <span>Reposts</span>
          </button>

          {(profile?.account_type === 'business' || profile?.account_type === 'creator') && (
            <button
              onClick={() => setActiveTab('shop')}
              className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
                activeTab === 'shop' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <ShopIcon className="w-3 h-3" filled={activeTab === 'shop'} />
              <span>Shop</span>
            </button>
          )}
          {isOwnProfile && (
            <button
              onClick={() => setActiveTab('saved')}
              className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
                activeTab === 'saved' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <BookmarkIcon className="w-3 h-3" />
              <span>Saved</span>
            </button>
          )}
          {isOwnProfile && (
            <button
              onClick={() => setActiveTab('drafts')}
              className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
                activeTab === 'drafts' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileEdit className="w-3 h-3" />
              <span>Drafts</span>
            </button>
          )}
          {isOwnProfile && (
            <button
              onClick={() => setActiveTab('archived')}
              className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
                activeTab === 'archived' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>Archived</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('tagged')}
            className={`flex-1 py-3 flex flex-col items-center justify-center gap-1 text-xs font-semibold tracking-wide uppercase transition-colors duration-200 border-t-2 -translate-y-px ${
              activeTab === 'tagged' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <TaggedIcon className="w-3 h-3" />
            <span>Tagged</span>
          </button>
        </div>

      {/* Content Grid */}
      {activeTab === 'shop' && (profile?.account_type === 'business' || profile?.account_type === 'creator') ? (
        <ShopTab userId={profileUserId!} isOwn={isOwnProfile} />
      ) : (
        <div className="grid grid-cols-3 gap-0.5 md:gap-1 mt-1">
          {activeTab === 'posts' && (
            !isOwnProfile && profile?.is_private && !canViewPrivateContent ? (
              <div className="col-span-3 empty-state py-12">
                <div className="empty-state-icon">
                  <Lock className="w-8 h-8" />
                </div>
                <p className="empty-state-title">This Account is Private</p>
                <p className="empty-state-description">
                  {hasPendingFollowRequest
                    ? 'Your follow request has been sent. Wait for approval to see their posts.'
                    : 'Follow this account to see their photos and videos.'}
                </p>
              </div>
            ) : postsLoading ? (
              Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="aspect-square skeleton-premium rounded-none" />
              ))
            ) : sortedUserPosts.length > 0 ? (
              sortedUserPosts.map((post: any) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPost({ ...post, __profile: profile })}
                  className="aspect-square block group relative overflow-hidden"
                >
                  <img
                    src={post.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                    alt="Post"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  {post.is_pinned && (
                    <Pin className="absolute top-2 right-2 w-5 h-5 text-white fill-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]" />
                  )}
                  <div className="ig-grid-overlay absolute inset-0 flex items-center justify-center gap-4 opacity-0 group-hover:opacity-100">
                    <span className="flex items-center gap-1 text-white font-semibold text-sm">
                      <Heart className="w-5 h-5 fill-white" />
                      {formatCount(post.likes_count || 0)}
                    </span>
                    <span className="flex items-center gap-1 text-white font-semibold text-sm">
                      <MessageCircle className="w-5 h-5 fill-white" />
                      {formatCount(post.comments_count || 0)}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <Camera className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Posts Yet</p>
                <p className="empty-state-description">When you share photos, they'll appear on your profile.</p>
              </div>
            )
          )}
          {activeTab === 'reels' && (
            !isOwnProfile && profile?.is_private && !canViewPrivateContent ? (
              <div className="col-span-3 empty-state py-12">
                <div className="empty-state-icon">
                  <Lock className="w-8 h-8" />
                </div>
                <p className="empty-state-title">This Account is Private</p>
                <p className="empty-state-description">
                  {hasPendingFollowRequest
                    ? 'Your follow request has been sent. Wait for approval to see their reels.'
                    : 'Follow this account to see their reels.'}
                </p>
              </div>
            ) : userReels && userReels.length > 0 ? (
              userReels.map((reel: any) => (
                <button
                  key={reel.id}
                  type="button"
                  onClick={() => navigate('/reels')}
                  className="aspect-square relative block group overflow-hidden"
                >
                  <img
                    src={reel.thumbnail_url || reel.video_url}
                    alt="Reel"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <ReelsIcon className="absolute bottom-2 right-2 w-4 h-4 text-white drop-shadow" />
                </button>
              ))
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <ReelsIcon className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Reels Yet</p>
                <p className="empty-state-description">Create your first reel to see it here.</p>
              </div>
            )
          )}
          {activeTab === 'saved' && isOwnProfile && (
            <>
              {/* Collections row */}
              <div className="col-span-3 mb-2">
                <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                  {/* All saved card */}
                  <button
                    type="button"
                    onClick={() => setSelectedCollectionId(null)}
                    className={`shrink-0 w-28 text-left rounded-lg overflow-hidden transition-all duration-200 card-premium shadow-sm-premium ${
                      selectedCollectionId === null ? 'ring-2 ring-primary' : 'hover:shadow-md-premium'
                    }`}
                  >
                    <div className="aspect-square w-full bg-muted flex items-center justify-center overflow-hidden">
                      <BookmarkIcon className="w-8 h-8 text-muted-foreground" />
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-semibold truncate">All saved</p>
                      <p className="text-[10px] text-muted-foreground">{savedPosts?.length || 0} posts</p>
                    </div>
                  </button>

                  {/* Collection cards */}
                  {collections.map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => setSelectedCollectionId(col.id)}
                      className={`shrink-0 w-28 text-left rounded-lg overflow-hidden transition-all duration-200 card-premium shadow-sm-premium ${
                        selectedCollectionId === col.id ? 'ring-2 ring-primary' : 'hover:shadow-md-premium'
                      }`}
                    >
                      <div className="aspect-square w-full bg-muted flex items-center justify-center overflow-hidden">
                        {col.cover_image ? (
                          <img src={col.cover_image} alt={col.name} className="w-full h-full object-cover" />
                        ) : (
                          <BookmarkIcon className="w-8 h-8 text-muted-foreground" />
                        )}
                      </div>
                      <div className="p-2">
                        <p className="text-xs font-semibold truncate">{col.name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {col.item_count != null ? `${col.item_count} posts` : 'Collection'}
                        </p>
                      </div>
                    </button>
                  ))}

                  {/* Create new collection card */}
                  <button
                    type="button"
                    onClick={() => setShowCreateCollectionDialog(true)}
                    className="shrink-0 w-28 text-left rounded-lg overflow-hidden border-2 border-dashed border-border hover:border-primary/50 transition-colors duration-200"
                  >
                    <div className="aspect-square w-full flex items-center justify-center">
                      <Plus className="w-8 h-8 text-muted-foreground" />
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-semibold text-muted-foreground">New</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Back to all button when viewing a specific collection */}
              {selectedCollectionId && (
                <div className="col-span-3 mb-2">
                  <button
                    onClick={() => setSelectedCollectionId(null)}
                    className="btn-press bg-secondary text-foreground font-semibold text-sm rounded-lg px-4 py-1.5 hover:bg-muted transition-colors inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back to all
                  </button>
                </div>
              )}

              {/* Saved posts grid (filtered by collection if selected) */}
              {(() => {
                const collectionPostIds = selectedCollectionId
                  ? new Set(collectionItems.map((it: any) => it.post_id).filter(Boolean))
                  : null;
                const visibleSaves = collectionPostIds
                  ? (savedPosts || []).filter((save: any) => save.posts && collectionPostIds.has(save.posts.id))
                  : (savedPosts || []);
                return visibleSaves.length > 0 ? (
                  visibleSaves.map((save: any) => (
                    <button
                      key={save.id}
                      type="button"
                      onClick={() =>
                        save.posts && setSelectedPost({ ...save.posts, __profile: profile })
                      }
                      className="aspect-square block group relative overflow-hidden"
                    >
                      <img
                        src={save.posts?.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                        alt="Saved"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </button>
                  ))
                ) : (
                  <div className="col-span-3 empty-state">
                    <div className="empty-state-icon">
                      <BookmarkIcon className="w-8 h-8" />
                    </div>
                    <p className="empty-state-title">
                      {selectedCollectionId ? 'No posts in this collection' : 'No Saved Posts'}
                    </p>
                    <p className="empty-state-description">
                      {selectedCollectionId
                        ? 'Save posts to this collection to see them here.'
                        : 'Save posts to find them again later.'}
                    </p>
                  </div>
                );
              })()}
            </>
          )}
          {activeTab === 'reposts' && (
            reposts && reposts.length > 0 ? (
              reposts.map((r: any) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => r.posts && setSelectedPost({ ...r.posts, __profile: profile })}
                  className="aspect-square block group relative overflow-hidden"
                >
                  <img
                    src={r.posts?.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                    alt="Repost"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <Repeat2 className="absolute top-2 right-2 w-4 h-4 text-white drop-shadow" />
                </button>
              ))
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <Repeat2 className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Reposts Yet</p>
                <p className="empty-state-description">Reposted photos and videos show up here.</p>
              </div>
            )
          )}
          {activeTab === 'drafts' && isOwnProfile && (
            draftPosts && draftPosts.length > 0 ? (
              draftPosts.map((post: any) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPost({ ...post, __profile: profile })}
                  className="aspect-square block group relative overflow-hidden"
                >
                  <img
                    src={post.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                    alt="Draft"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] opacity-80"
                  />
                  <FileEdit className="absolute top-2 right-2 w-4 h-4 text-white drop-shadow" />
                </button>
              ))
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <FileEdit className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Drafts</p>
                <p className="empty-state-description">Posts you save as drafts will appear here.</p>
              </div>
            )
          )}
          {activeTab === 'archived' && isOwnProfile && (
            (archivedStories && archivedStories.length > 0) || (archivedPosts && archivedPosts.length > 0) ? (
              <>
                {/* Archived stories grid (Feature 3) */}
                {archivedStories && archivedStories.length > 0 && (
                  <>
                    <div className="col-span-3 flex items-center gap-2 px-1 pt-4 pb-1 text-eyebrow">
                      <span>Story Archive</span>
                    </div>
                    {archivedStories.map((story: any) => (
                      <button
                        key={story.id}
                        type="button"
                        onClick={handleOpenArchivedStories}
                        className="aspect-square block group relative overflow-hidden"
                      >
                        {story.media_type === 'video' ? (
                          <video
                            src={story.media_url}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] opacity-90"
                            muted
                            playsInline
                          />
                        ) : (
                          <img
                            src={story.media_url || 'https://via.placeholder.com/400'}
                            alt="Archived story"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] opacity-90"
                          />
                        )}
                        <div className="absolute top-2 left-2 w-6 h-6 rounded-full border-2 border-white flex items-center justify-center bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600">
                          <span className="text-white text-[10px] font-bold">S</span>
                        </div>
                      </button>
                    ))}
                    <div className="col-span-3 h-2" />
                  </>
                )}
                {/* Archived posts grid */}
                {archivedPosts && archivedPosts.length > 0 && (
                  <>
                    <div className="col-span-3 flex items-center gap-2 px-1 pt-2 pb-1 text-eyebrow">
                      <span>Post Archive</span>
                    </div>
                    {archivedPosts.map((post: any) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => setSelectedPost({ ...post, __profile: profile })}
                        className="aspect-square block group relative overflow-hidden"
                      >
                        <img
                          src={post.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                          alt="Archived"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] opacity-60"
                        />
                        <Archive className="absolute top-2 right-2 w-4 h-4 text-white drop-shadow" />
                      </button>
                    ))}
                  </>
                )}
              </>
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <Archive className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Archived Posts</p>
                <p className="empty-state-description">Posts and stories you archive will appear here.</p>
              </div>
            )
          )}
          {activeTab === 'tagged' && (
            taggedPosts && taggedPosts.length > 0 ? (
              taggedPosts.map((post: any) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPost({ ...post, __profile: profile })}
                  className="aspect-square block group relative overflow-hidden"
                >
                  <img
                    src={post.post_images?.[0]?.image_url || 'https://via.placeholder.com/400'}
                    alt="Tagged"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <TaggedIcon className="absolute bottom-2 right-2 w-4 h-4 text-white drop-shadow" />
                </button>
              ))
            ) : (
              <div className="col-span-3 empty-state">
                <div className="empty-state-icon">
                  <TaggedIcon className="w-8 h-8" />
                </div>
                <p className="empty-state-title">No Photos</p>
                <p className="empty-state-description">Photos of you will appear here.</p>
              </div>
            )
          )}


        </div>
      )}
      </div>

      {/* Post detail dialog */}
      <Dialog open={!!selectedPost} onOpenChange={(open) => !open && setSelectedPost(null)}>
        <DialogContent className="max-w-[500px] p-0 overflow-hidden max-h-[90vh] overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>Post</DialogTitle>
          </DialogHeader>
          {selectedPost && profile && (
            <PostCard
              post={{
                id: selectedPost.id,
                user_id: selectedPost.user_id,
                caption: selectedPost.caption ?? null,
                location: selectedPost.location ?? null,
                likes_count: selectedPost.likes_count ?? 0,
                comments_count: selectedPost.comments_count ?? 0,
                created_at: selectedPost.created_at,
                views_count: selectedPost.views_count,
                reach_count: selectedPost.reach_count,
                is_pinned: selectedPost.is_pinned ?? false,
                images: (selectedPost.post_images || []).map((img: any) => ({
                  id: img.id,
                  image_url: img.image_url,
                  position: img.position ?? 0,
                })),
                profile: {
                  user_id: profile.user_id,
                  username: profile.username,
                  display_name: profile.display_name,
                  avatar_url: profile.avatar_url || defaultAvatar,
                  is_verified: (profile as any).is_verified ?? false,
                },
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Note dialog (own profile only) */}
      <Dialog open={showNoteDialog} onOpenChange={setShowNoteDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{myNote ? 'Edit your note' : 'Add a note'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Notes are visible to your followers and disappear after a few days.
            </p>
            <Textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Share what you're up to..."
              rows={3}
              maxLength={60}
            />
            <div className="flex items-center justify-between gap-2">
              {myNote && (
                <Button
                  variant="ghost"
                  onClick={handleDeleteNote}
                  disabled={deleteNote.isPending}
                  className="text-destructive hover:text-destructive"
                >
                  {deleteNote.isPending ? 'Deleting...' : 'Delete note'}
                </Button>
              )}
              <div className="flex gap-2 ml-auto">
                <Button variant="secondary" onClick={() => setShowNoteDialog(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveNote}
                  disabled={createNote.isPending || !noteText.trim()}
                  className="bg-primary hover:bg-primary/90"
                >
                  {createNote.isPending ? 'Saving...' : 'Share'}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Close Friends dialog (own profile only) */}
      <Dialog open={showCloseFriendsDialog} onOpenChange={setShowCloseFriendsDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Close Friends</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {closeFriends && closeFriends.length > 0 ? (
              closeFriends.map((friend) => (
                <div key={friend.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/60">
                  <Avatar src={friend.avatar_url || undefined} alt={friend.username} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-semibold text-sm truncate">{friend.username}</span>
                      {friend.is_verified && <span className="text-blue-500 text-xs">✓</span>}
                    </div>
                    {friend.display_name && (
                      <p className="text-xs text-muted-foreground truncate">{friend.display_name}</p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-10 text-center text-muted-foreground">
                <Users className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="font-semibold text-sm">No Close Friends yet</p>
                <p className="text-xs mt-1">
                  Add close friends from{' '}
                  <button
                    className="text-primary font-semibold"
                    onClick={() => navigate('/settings')}
                  >
                    Settings
                  </button>
                  .
                </p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create collection dialog (own profile only) */}
      <Dialog open={showCreateCollectionDialog} onOpenChange={setShowCreateCollectionDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New Collection</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Organize your saved posts into collections.
            </p>
            <div className="space-y-2">
              <Label>Collection name</Label>
              <Input
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="e.g., Recipes, Travel, Inspiration"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateCollection();
                }}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setShowCreateCollectionDialog(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleCreateCollection}
                disabled={isCreatingCollection || !newCollectionName.trim()}
                className="bg-primary hover:bg-primary/90"
              >
                {isCreatingCollection ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Fundraiser Dialog */}
      <Dialog open={showFundraiserDialog} onOpenChange={setShowFundraiserDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create a fundraiser</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="fr-title">Title</Label>
              <Input
                id="fr-title"
                placeholder="Fundraiser title"
                value={fundraiserForm.title}
                onChange={(e) => setFundraiserForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-desc">Description</Label>
              <Textarea
                id="fr-desc"
                placeholder="Tell people what this fundraiser is for…"
                rows={3}
                value={fundraiserForm.description}
                onChange={(e) => setFundraiserForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="fr-goal">Goal amount</Label>
                <Input
                  id="fr-goal"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="1000"
                  value={fundraiserForm.goal_amount}
                  onChange={(e) => setFundraiserForm((f) => ({ ...f, goal_amount: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fr-currency">Currency</Label>
                <Select
                  value={fundraiserForm.currency}
                  onValueChange={(v) => setFundraiserForm((f) => ({ ...f, currency: v }))}
                >
                  <SelectTrigger id="fr-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="GBP">GBP</SelectItem>
                    <SelectItem value="JPY">JPY</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-deadline">Deadline (optional)</Label>
              <Input
                id="fr-deadline"
                type="date"
                value={fundraiserForm.deadline}
                onChange={(e) => setFundraiserForm((f) => ({ ...f, deadline: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowFundraiserDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateFundraiser} disabled={createFundraiser.isPending}>
              {createFundraiser.isPending ? 'Creating…' : 'Create'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Archived Stories Viewer (Feature 3) */}
      {archiveStoryViewerOpen && archivedStoryGroups.length > 0 && (
        <StoryViewer
          stories={archivedStoryGroups}
          initialUserIndex={0}
          onClose={() => setArchiveStoryViewerOpen(false)}
          onMarkViewed={() => {}}
        />
      )}

      {/* Followers / Following list */}
      <FollowListModal
        open={!!followListType}
        onClose={() => setFollowListType(null)}
        type={followListType || 'followers'}
        userId={profileUserId}
      />

      {/* Report User dialog (item #10) */}
      <ReportDialog
        open={reportUserOpen}
        onOpenChange={setReportUserOpen}
        targetType="user"
        targetId={profileUserId || ''}
      />
    </div>

  );
};

export default Profile;
