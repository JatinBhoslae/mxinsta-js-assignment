import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Camera,
  ChevronRight,
  Globe,
  Loader2,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUserProfile, useUpdateProfile } from '@/hooks/useProfile';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AccountTypeSwitcher } from '@/components/profile/AccountTypeSwitcher';
import { PrivateAccountToggle } from '@/components/profile/PrivateAccountToggle';

const BIO_MAX_LENGTH = 150;

const GENDER_OPTIONS = [
  'Prefer not to say',
  'Female',
  'Male',
  'Non-binary',
  'Custom',
];

type SettingsSectionId =
  | 'edit-profile'
  | 'personal'
  | 'privacy'
  | 'account-type'
  | 'notifications'
  | 'appearance';

const SETTINGS_NAV: {
  id: SettingsSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
}[] = [
  { id: 'edit-profile', label: 'Edit profile', icon: User, to: '/settings/edit-profile' },
  { id: 'personal', label: 'Personal info', icon: Settings },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'account-type', label: 'Account type', icon: Briefcase },
  { id: 'notifications', label: 'Notifications', icon: Users },
  { id: 'appearance', label: 'Appearance', icon: UserPlus },
];

const parseBioLinks = (raw: unknown): { url: string; label: string }[] => {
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

const EditProfile: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: profile, isLoading } = useCurrentUserProfile();
  const updateProfile = useUpdateProfile();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [bio, setBio] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [gender, setGender] = useState('');
  const [links, setLinks] = useState<{ url: string; label: string }[]>([
    { url: '', label: '' },
  ]);
  const [accountType, setAccountType] = useState<'personal' | 'creator' | 'business'>('personal');
  const [isPrivate, setIsPrivate] = useState(false);
  const [showThreadsBadge, setShowThreadsBadge] = useState(true);
  const [aiGeneratedLabel, setAiGeneratedLabel] = useState(false);
  const [showAccountSuggestions, setShowAccountSuggestions] = useState(true);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name || '');
    setUsername(profile.username || '');
    setWebsiteUrl(profile.website_url || '');
    setBio(profile.bio || '');
    setPronouns(profile.pronouns || '');
    setGender(profile.gender || '');
    const parsed = parseBioLinks(profile.bio_links);
    setLinks(parsed.length > 0 ? parsed : [{ url: '', label: '' }]);
    setAccountType(profile.account_type || 'personal');
    setIsPrivate(profile.is_private || false);
    setShowThreadsBadge(profile.show_threads_badge ?? true);
    setAiGeneratedLabel(profile.ai_generated_label ?? false);
    setShowAccountSuggestions(profile.show_account_suggestions ?? true);
  }, [profile]);

  const defaultAvatar = useMemo(
    () =>
      `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
        profile?.username || user?.email || 'user',
      )}`,
    [profile?.username, user?.email],
  );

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

      const {
        data: { publicUrl },
      } = api.storage.from('avatars').getPublicUrl(fileName);

      await updateProfile.mutateAsync({ avatar_url: publicUrl });

      toast({
        title: 'Success',
        description: 'Profile photo updated!',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to upload photo';
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  const updateLink = (index: number, field: 'url' | 'label', value: string) => {
    setLinks((prev) => prev.map((l, i) => (i === index ? { ...l, [field]: value } : l)));
  };

  const addLink = () => {
    setLinks((prev) => [...prev, { url: '', label: '' }]);
  };

  const removeLink = (index: number) => {
    setLinks((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0 ? next : [{ url: '', label: '' }];
    });
  };

  const handleSave = async () => {
    if (!displayName.trim()) {
      toast({
        title: 'Name required',
        description: 'Please enter a display name.',
        variant: 'destructive',
      });
      return;
    }
    if (!username.trim()) {
      toast({
        title: 'Username required',
        description: 'Please enter a username.',
        variant: 'destructive',
      });
      return;
    }
    if (websiteUrl.trim() && !/^https?:\/\//i.test(websiteUrl.trim())) {
      toast({
        title: 'Invalid website',
        description: 'Website must start with http:// or https://.',
        variant: 'destructive',
      });
      return;
    }
    if (bio.length > BIO_MAX_LENGTH) {
      toast({
        title: 'Bio too long',
        description: `Bio must be ${BIO_MAX_LENGTH} characters or fewer.`,
        variant: 'destructive',
      });
      return;
    }

    const bio_links = links
      .filter((l) => l.url.trim())
      .map((l) => ({ url: l.url.trim(), label: l.label.trim() || l.url.trim() }));

    setSaving(true);
    try {
      await updateProfile.mutateAsync({
        display_name: displayName.trim(),
        username: username.trim().toLowerCase(),
        website_url: websiteUrl.trim() || null,
        bio: bio.trim() || null,
        pronouns: pronouns.trim() || null,
        bio_links: bio_links.length > 0 ? bio_links : null,
        account_type: accountType,
        is_private: accountType === 'personal' ? isPrivate : false,
        gender: gender || null,
        show_threads_badge: showThreadsBadge,
        ai_generated_label: aiGeneratedLabel,
        show_account_suggestions: showAccountSuggestions,
      });
      toast({
        title: 'Profile updated',
        description: 'Your changes have been saved.',
      });
      navigate('/profile');
    } catch {
      // Error handled in mutation
    } finally {
      setSaving(false);
    }
  };

  const filteredNav = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SETTINGS_NAV;
    return SETTINGS_NAV.filter((item) => item.label.toLowerCase().includes(q));
  }, [searchQuery]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Mobile header */}
      <header className="sticky top-0 z-40 lg:hidden glass-premium border-b border-border/50">
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn-press text-foreground"
            aria-label="Back"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-lg font-semibold">Edit profile</h1>
        </div>
      </header>

      <div className="max-w-[1000px] mx-auto px-0 lg:px-6 py-0 lg:py-8 lg:flex lg:gap-10">
        {/* Settings sidebar (desktop) */}
        <aside className="hidden lg:block w-64 shrink-0">
          <div className="sticky top-8">
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2 px-3 py-2 mb-4 text-base font-semibold text-foreground hover:opacity-80 transition-opacity btn-press"
            >
              <Settings className="w-5 h-5" />
              Settings
            </button>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="pl-9 h-9 bg-secondary border-transparent rounded-lg text-sm"
              />
            </div>

            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              How you use MXInsta
            </p>
            <nav className="space-y-0.5">
              {filteredNav.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === 'edit-profile';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.to) navigate(item.to);
                      else navigate('/settings');
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors duration-200 btn-press ${
                      isActive
                        ? 'bg-secondary text-foreground font-semibold'
                        : 'text-foreground hover:bg-secondary/50'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isActive && <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
                  </button>
                );
              })}
              {filteredNav.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted-foreground">No settings found.</p>
              )}
            </nav>
          </div>
        </aside>

        {/* Main form column */}
        <main className="flex-1 min-w-0 lg:max-w-[520px]">
          <div className="px-4 lg:px-0 py-5 lg:py-0 space-y-5">
            {/* Avatar row */}
            <section className="flex items-center gap-5 py-2">
              <input
                type="file"
                ref={avatarInputRef}
                onChange={handleAvatarChange}
                accept="image/*"
                className="hidden"
              />
              <button
                type="button"
                onClick={handleAvatarClick}
                disabled={avatarUploading}
                className="relative shrink-0 rounded-full focus:outline-none disabled:cursor-default"
                aria-label="Change profile photo"
              >
                <img
                  src={profile?.avatar_url || defaultAvatar}
                  alt={profile?.username || 'User'}
                  className="w-20 h-20 rounded-full object-cover bg-muted ring-2 ring-border"
                />
                {avatarUploading && (
                  <span className="absolute inset-0 rounded-full bg-background/60 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-foreground" />
                  </span>
                )}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold truncate">
                  {profile?.username || username || 'username'}
                </p>
                <button
                  type="button"
                  onClick={handleAvatarClick}
                  disabled={avatarUploading}
                  className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:opacity-80 transition-opacity btn-press disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" />
                  {avatarUploading ? 'Uploading...' : 'Change photo'}
                </button>
              </div>
            </section>

            {/* Name */}
            <div className="space-y-1.5">
              <Label htmlFor="edit-display-name" className="text-sm font-semibold">
                Name
              </Label>
              <Input
                id="edit-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="input-premium h-11 text-sm"
              />
            </div>

            {/* Username */}
            <div className="space-y-1.5">
              <Label htmlFor="edit-username" className="text-sm font-semibold">
                Username
              </Label>
              <Input
                id="edit-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                placeholder="username"
                className="input-premium h-11 text-sm"
              />
            </div>

            {/* Website */}
            <div className="space-y-1.5">
              <Label htmlFor="edit-website" className="text-sm font-semibold flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-muted-foreground" />
                Website
              </Label>
              <Input
                id="edit-website"
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="input-premium h-11 text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Add a website to your profile so people can learn more about you.
              </p>
            </div>

            {/* Pronouns */}
            <div className="space-y-1.5">
              <Label htmlFor="edit-pronouns" className="text-sm font-semibold">
                Pronouns
              </Label>
              <Input
                id="edit-pronouns"
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
                placeholder="e.g., he/him, she/her, they/them"
                className="input-premium h-11 text-sm"
              />
            </div>

            {/* Bio */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="edit-bio" className="text-sm font-semibold">
                  Bio
                </Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {bio.length}/{BIO_MAX_LENGTH}
                </span>
              </div>
              <Textarea
                id="edit-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX_LENGTH))}
                placeholder="Tell people about yourself"
                rows={4}
                maxLength={BIO_MAX_LENGTH}
                className="input-premium text-sm resize-none"
              />
            </div>

            {/* Bio links */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Links</Label>
              {links.map((link, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <Input
                    value={link.url}
                    onChange={(e) => updateLink(index, 'url', e.target.value)}
                    placeholder="https://..."
                    className="input-premium h-10 text-sm flex-1"
                  />
                  <Input
                    value={link.label}
                    onChange={(e) => updateLink(index, 'label', e.target.value)}
                    placeholder="Label"
                    className="input-premium h-10 text-sm w-28 sm:w-36"
                  />
                  <button
                    type="button"
                    onClick={() => removeLink(index)}
                    disabled={links.length === 1 && !link.url && !link.label}
                    className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-secondary/60 transition-colors btn-press disabled:opacity-30 disabled:cursor-not-allowed"
                    aria-label="Remove link"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {links.length < 5 && (
                <button
                  type="button"
                  onClick={addLink}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:opacity-80 transition-opacity btn-press"
                >
                  <Plus className="w-4 h-4" />
                  Add link
                </button>
              )}
            </div>

            {/* Gender dropdown */}
            <div className="space-y-1.5">
              <Label htmlFor="edit-gender" className="text-sm font-semibold">
                Gender
              </Label>
              <Select value={gender || 'unset'} onValueChange={(v) => setGender(v === 'unset' ? '' : v)}>
                <SelectTrigger id="edit-gender" className="input-premium h-11 text-sm">
                  <SelectValue placeholder="Prefer not to say" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">Prefer not to say</SelectItem>
                  {GENDER_OPTIONS.filter((o) => o !== 'Prefer not to say').map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                This won't be part of your public profile.
              </p>
            </div>

            {/* Instagram-style toggles */}
            <div className="rounded-xl border border-border bg-card divide-y divide-border">
              <div className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <Label htmlFor="show-threads-badge" className="text-sm font-semibold cursor-pointer">
                    Show Threads badge
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Display a badge on your profile that links to your Threads account.
                  </p>
                </div>
                <Switch
                  id="show-threads-badge"
                  checked={showThreadsBadge}
                  onCheckedChange={setShowThreadsBadge}
                />
              </div>

              <div className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <Label htmlFor="ai-generated-label" className="text-sm font-semibold cursor-pointer">
                    AI-generated profile
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Let people know this profile is managed by AI or contains AI-generated content.
                  </p>
                </div>
                <Switch
                  id="ai-generated-label"
                  checked={aiGeneratedLabel}
                  onCheckedChange={setAiGeneratedLabel}
                />
              </div>

              <div className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <Label htmlFor="show-account-suggestions" className="text-sm font-semibold cursor-pointer">
                    Show account suggestions on profiles
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Choose whether people can see similar account suggestions on your profile, and whether your account can be suggested to others.
                  </p>
                </div>
                <Switch
                  id="show-account-suggestions"
                  checked={showAccountSuggestions}
                  onCheckedChange={setShowAccountSuggestions}
                />
              </div>
            </div>

            {/* Account type */}
            <div className="rounded-xl border border-border bg-card p-4">
              <AccountTypeSwitcher value={accountType} onChange={setAccountType} />
            </div>

            {/* Private account */}
            <PrivateAccountToggle
              isPrivate={isPrivate}
              onChange={setIsPrivate}
              disabled={accountType !== 'personal'}
            />

            {/* Muted note */}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Certain profile info, like your name, bio, and links, is visible to everyone. To manage
              what you share, go to{' '}
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="text-foreground underline underline-offset-2 hover:opacity-80"
              >
                Settings
              </button>
              .
            </p>

            {/* Save */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || updateProfile.isPending}
              className="btn-gradient btn-press w-full h-11 rounded-lg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {(saving || updateProfile.isPending) && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving || updateProfile.isPending ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </main>
      </div>
    </div>
  );
};

export default EditProfile;
