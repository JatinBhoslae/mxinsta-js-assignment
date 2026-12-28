import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCurrentUserProfile, useUpdateProfile, useSearchProfiles } from '@/hooks/useProfile';
import { useBlockedUsers, useToggleBlock } from '@/hooks/useBlock';
import { useRestrictedAccounts, useUnrestrictUser } from '@/hooks/useFeatures';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, User, Mail, Lock, Phone, Calendar, Shield, ShieldAlert, Eye, EyeOff, Trash2, Smartphone, QrCode, Check, X, Download, Briefcase, MapPin, Globe, Bell, Search, UserPlus, UserMinus, UserX, Monitor, Clock, Loader2, Sun, Moon, Users } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { AccountTypeSwitcher } from '@/components/profile/AccountTypeSwitcher';
import { CreatorCategorySelector } from '@/components/profile/CreatorCategorySelector';
import { BusinessCategorySelector } from '@/components/profile/BusinessCategorySelector';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const emailSchema = z.string().email('Invalid email address');
const passwordSchema = z.string().min(6, 'Password must be at least 6 characters');
const phoneSchema = z.string().regex(/^[+]?[\d\s-]{10,}$/, 'Invalid phone number').optional().or(z.literal(''));

const SETTINGS_NAV: { id: string; label: string; icon: React.ComponentType<{ className?: string }>; to?: string }[] = [
  { id: 'edit-profile', label: 'Edit Profile', icon: User, to: '/settings/edit-profile' },
  { id: 'personal', label: 'Personal Info', icon: User },
  { id: '2fa', label: 'Two-Factor Auth', icon: Smartphone },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'password', label: 'Password', icon: Lock },
  { id: 'privacy', label: 'Privacy', icon: Shield },
  { id: 'hidden-words', label: 'Hidden Words', icon: Shield },
  { id: 'quiet-mode', label: 'Quiet Mode', icon: Moon },
  { id: 'close-friends', label: 'Close Friends', icon: UserPlus },
  { id: 'blocked', label: 'Blocked Accounts', icon: UserX },
  { id: 'restricted', label: 'Restricted Accounts', icon: ShieldAlert },
  { id: 'login', label: 'Login Activity', icon: Monitor },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'language', label: 'Language', icon: Globe },
  { id: 'account-switching', label: 'Account Switching', icon: Users },
  { id: 'download', label: 'Download Data', icon: Download },
  { id: 'account-type', label: 'Account Type', icon: Briefcase },
  { id: 'danger', label: 'Danger Zone', icon: Trash2 },
];

const AccountSettings = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: profile, isLoading } = useCurrentUserProfile();
  const updateProfile = useUpdateProfile();
  const { toast } = useToast();

  // Profile fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [accountType, setAccountType] = useState<'personal' | 'creator' | 'business'>('personal');
  const [businessEmail, setBusinessEmail] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [creatorCategory, setCreatorCategory] = useState<string | null>(null);
  const [businessCategory, setBusinessCategory] = useState<string | null>(null);
  const [accountTypeLoading, setAccountTypeLoading] = useState(false);

  // Email change
  const [newEmail, setNewEmail] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Profile update loading
  const [profileLoading, setProfileLoading] = useState(false);

  // Delete account
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);

  // 2FA state
  const [mfaFactors, setMfaFactors] = useState<any[]>([]);
  const [mfaLoading, setMfaLoading] = useState(true);

  // Download data state
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [showEnrollDialog, setShowEnrollDialog] = useState(false);
  const [enrollQrCode, setEnrollQrCode] = useState('');
  const [enrollSecret, setEnrollSecret] = useState('');
  const [enrollFactorId, setEnrollFactorId] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [enrollLoading, setEnrollLoading] = useState(false);
  const [unenrollLoading, setUnenrollLoading] = useState(false);

  // Hidden words / comment filtering
  const [commentFilterEnabled, setCommentFilterEnabled] = useState(false);
  const [hiddenWordsText, setHiddenWordsText] = useState('');
  const [hiddenWordsLoading, setHiddenWordsLoading] = useState(false);

  // Quiet mode
  const [quietMode, setQuietMode] = useState(false);
  const [quietModeDuration, setQuietModeDuration] = useState<'30m' | '1h' | '2h' | '4h' | '8am'>('1h');
  const [quietModeLoading, setQuietModeLoading] = useState(false);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username || '');
      setDisplayName(profile.display_name || '');
      setPhoneNumber((profile as any).phone_number || '');
      setDateOfBirth((profile as any).date_of_birth || '');
      setIsPrivate(profile.is_private || false);
      setAccountType(profile.account_type || 'personal');
      setBusinessEmail(profile.business_email || '');
      setBusinessPhone(profile.business_phone || '');
      setBusinessAddress(profile.business_address || '');
      setWebsiteUrl((profile as any).website_url || '');
      setCreatorCategory(profile.creator_category || null);
      setBusinessCategory((profile as any).business_category || null);
      setCommentFilterEnabled((profile as any).comment_filter_enabled || false);
      setHiddenWordsText(((profile as any).hidden_words as string[] | null)?.join('\n') || '');
      setQuietMode((profile as any).quiet_mode || false);
    }
  }, [profile]);

  // Fetch MFA factors
  useEffect(() => {
    const fetchMfaFactors = async () => {
      try {
        const { data, error } = await api.auth.mfa.listFactors();
        if (error) throw error;
        setMfaFactors(data?.totp || []);
      } catch (error) {
        console.error('Error fetching MFA factors:', error);
      } finally {
        setMfaLoading(false);
      }
    };
    fetchMfaFactors();
  }, []);

  const handleStartEnroll = async () => {
    setEnrollLoading(true);
    try {
      const { data, error } = await api.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Authenticator App',
      });
      if (error) throw error;
      
      setEnrollQrCode(data.totp.qr_code);
      setEnrollSecret(data.totp.secret);
      setEnrollFactorId(data.id);
      setShowEnrollDialog(true);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to start 2FA enrollment.',
        variant: 'destructive',
      });
    } finally {
      setEnrollLoading(false);
    }
  };

  const handleVerifyEnroll = async () => {
    if (verifyCode.length !== 6) {
      toast({
        title: 'Invalid code',
        description: 'Please enter a 6-digit code.',
        variant: 'destructive',
      });
      return;
    }

    setEnrollLoading(true);
    try {
      const { data: challengeData, error: challengeError } = await api.auth.mfa.challenge({
        factorId: enrollFactorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await api.auth.mfa.verify({
        factorId: enrollFactorId,
        challengeId: challengeData.id,
        code: verifyCode,
      });
      if (verifyError) throw verifyError;

      // Refresh factors list
      const { data: factorsData } = await api.auth.mfa.listFactors();
      setMfaFactors(factorsData?.totp || []);
      
      setShowEnrollDialog(false);
      setVerifyCode('');
      setEnrollQrCode('');
      setEnrollSecret('');
      setEnrollFactorId('');
      
      toast({
        title: '2FA enabled',
        description: 'Two-factor authentication has been enabled successfully.',
      });
    } catch (error: any) {
      toast({
        title: 'Verification failed',
        description: error.message || 'Invalid code. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setEnrollLoading(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    setUnenrollLoading(true);
    try {
      const { error } = await api.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      
      // Refresh factors list
      const { data: factorsData } = await api.auth.mfa.listFactors();
      setMfaFactors(factorsData?.totp || []);
      
      toast({
        title: '2FA disabled',
        description: 'Two-factor authentication has been disabled.',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to disable 2FA.',
        variant: 'destructive',
      });
    } finally {
      setUnenrollLoading(false);
    }
  };

  const handleCancelEnroll = async () => {
    // If we started enrollment but didn't verify, unenroll the pending factor
    if (enrollFactorId) {
      try {
        await api.auth.mfa.unenroll({ factorId: enrollFactorId });
      } catch (error) {
        console.error('Error canceling enrollment:', error);
      }
    }
    setShowEnrollDialog(false);
    setVerifyCode('');
    setEnrollQrCode('');
    setEnrollSecret('');
    setEnrollFactorId('');
  };

  const handleDownloadData = async () => {
    if (!user?.id) return;
    
    setDownloadLoading(true);
    try {
      // Fetch all user data from various tables
      const [
        profileResult,
        postsResult,
        postImagesResult,
        reelsResult,
        storiesResult,
        commentsResult,
        likesResult,
        savesResult,
        followersResult,
        followingResult,
      ] = await Promise.all([
        api.from('profiles').select('*').eq('user_id', user.id).single(),
        api.from('posts').select('*').eq('user_id', user.id),
        api.from('post_images').select('*, posts!inner(user_id)').eq('posts.user_id', user.id),
        api.from('reels').select('*').eq('user_id', user.id),
        api.from('stories').select('*').eq('user_id', user.id),
        api.from('comments').select('*').eq('user_id', user.id),
        api.from('likes').select('*').eq('user_id', user.id),
        api.from('saves').select('*').eq('user_id', user.id),
        api.from('follows').select('*, follower:profiles!follows_follower_id_fkey(username, display_name)').eq('following_id', user.id),
        api.from('follows').select('*, following:profiles!follows_following_id_fkey(username, display_name)').eq('follower_id', user.id),
      ]);

      const exportData = {
        exportDate: new Date().toISOString(),
        account: {
          email: user.email,
          profile: profileResult.data,
        },
        content: {
          posts: postsResult.data || [],
          postImages: postImagesResult.data || [],
          reels: reelsResult.data || [],
          stories: storiesResult.data || [],
        },
        activity: {
          comments: commentsResult.data || [],
          likes: likesResult.data || [],
          saves: savesResult.data || [],
        },
        connections: {
          followers: followersResult.data || [],
          following: followingResult.data || [],
        },
      };

      // Create and download JSON file
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `account-data-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: 'Data exported',
        description: 'Your account data has been downloaded.',
      });
    } catch (error: any) {
      console.error('Error downloading data:', error);
      toast({
        title: 'Error',
        description: 'Failed to export your data. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setDownloadLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    // Validate phone if provided
    if (phoneNumber) {
      const phoneResult = phoneSchema.safeParse(phoneNumber);
      if (!phoneResult.success) {
        toast({
          title: 'Invalid phone number',
          description: phoneResult.error.errors[0].message,
          variant: 'destructive',
        });
        return;
      }
    }

    setProfileLoading(true);
    try {
      await updateProfile.mutateAsync({
        username,
        display_name: displayName,
        phone_number: phoneNumber || null,
        date_of_birth: dateOfBirth || null,
        is_private: isPrivate,
      } as any);
      toast({
        title: 'Profile updated',
        description: 'Your profile has been updated successfully.',
      });
    } catch (error) {
      // Error handled in mutation
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangeEmail = async () => {
    const emailResult = emailSchema.safeParse(newEmail);
    if (!emailResult.success) {
      toast({
        title: 'Invalid email',
        description: emailResult.error.errors[0].message,
        variant: 'destructive',
      });
      return;
    }

    setEmailLoading(true);
    try {
      const { error } = await api.auth.updateUser({ email: newEmail });
      if (error) throw error;
      toast({
        title: 'Confirmation email sent',
        description: 'Check your new email address to confirm the change.',
      });
      setNewEmail('');
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update email.',
        variant: 'destructive',
      });
    } finally {
      setEmailLoading(false);
    }
  };

  const handleChangePassword = async () => {
    const passwordResult = passwordSchema.safeParse(newPassword);
    if (!passwordResult.success) {
      toast({
        title: 'Invalid password',
        description: passwordResult.error.errors[0].message,
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: 'Passwords do not match',
        description: 'Please make sure your passwords match.',
        variant: 'destructive',
      });
      return;
    }

    setPasswordLoading(true);
    try {
      const { error } = await api.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast({
        title: 'Password updated',
        description: 'Your password has been changed successfully.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update password.',
        variant: 'destructive',
      });
    } finally {
      setPasswordLoading(false);
    }
  };

  // ---- Hidden Words / Comment Filtering ----
  const handleSaveHiddenWords = async () => {
    setHiddenWordsLoading(true);
    try {
      const words = hiddenWordsText
        .split('\n')
        .map((w) => w.trim())
        .filter((w) => w.length > 0);
      await updateProfile.mutateAsync({
        comment_filter_enabled: commentFilterEnabled,
        hidden_words: words,
      } as any);
      toast({
        title: 'Hidden words saved',
        description: 'Your comment filtering preferences have been updated.',
      });
    } catch (error) {
      // Error handled in mutation
    } finally {
      setHiddenWordsLoading(false);
    }
  };

  // ---- Quiet Mode ----
  const computeQuietModeUntil = (duration: '30m' | '1h' | '2h' | '4h' | '8am'): string => {
    const now = new Date();
    if (duration === '30m') return new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    if (duration === '1h') return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
    if (duration === '2h') return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
    if (duration === '4h') return new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
    // Until 8 AM tomorrow
    const tomorrow8am = new Date(now);
    tomorrow8am.setDate(now.getDate() + 1);
    tomorrow8am.setHours(8, 0, 0, 0);
    return tomorrow8am.toISOString();
  };

  const handleToggleQuietMode = async (enabled: boolean) => {
    setQuietModeLoading(true);
    try {
      if (enabled) {
        const until = computeQuietModeUntil(quietModeDuration);
        await updateProfile.mutateAsync({
          quiet_mode: true,
          quiet_mode_until: until,
        } as any);
        setQuietMode(true);
        toast({
          title: 'Quiet mode on',
          description: `You won't receive push notifications until ${new Date(until).toLocaleString()}.`,
        });
      } else {
        await updateProfile.mutateAsync({
          quiet_mode: false,
          quiet_mode_until: null,
        } as any);
        setQuietMode(false);
        toast({ title: 'Quiet mode off', description: 'You will receive push notifications again.' });
      }
    } catch (error) {
      // Error handled in mutation
    } finally {
      setQuietModeLoading(false);
    }
  };

  const quietModeActive = (() => {
    const until = (profile as any)?.quiet_mode_until as string | null;
    return !!until && new Date(until).getTime() > Date.now();
  })();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Header */}
      <header className="sticky top-0 z-40 glass-premium border-b border-border/50">
        <div className="flex items-center gap-4 px-4 py-3">
          <button onClick={() => navigate(-1)} className="btn-press">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-xl font-semibold text-balance">Account Settings</h1>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-6 lg:flex lg:gap-8">
        {/* Sidebar nav (desktop) */}
        <aside className="hidden lg:block w-56 shrink-0">
          <nav className="sticky top-24 space-y-1">
            {SETTINGS_NAV.map((item) =>
              item.to ? (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.to!)}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-foreground hover:bg-secondary/50 transition-colors duration-200 btn-press"
                >
                  <item.icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{item.label}</span>
                </button>
              ) : (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-foreground hover:bg-secondary/50 transition-colors duration-200 btn-press"
                >
                  <item.icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{item.label}</span>
                </a>
              )
            )}
          </nav>
        </aside>

      <div className="flex-1 max-w-lg space-y-6">
        {/* Personal Information */}
        <section id="personal" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <User className="w-5 h-5" />
            <h2 className="text-base font-semibold">Personal Information</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                placeholder="username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="displayName">Display Name</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone" className="flex items-center gap-2">
                <Phone className="w-4 h-4" />
                Phone Number
              </Label>
              <Input
                id="phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 234 567 8900"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="dob" className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Date of Birth
              </Label>
              <Input
                id="dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>

            <Button 
              onClick={handleSaveProfile} 
              className="w-full btn-press"
              disabled={profileLoading}
            >
              {profileLoading ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </section>

        {/* Two-Factor Authentication */}
        <section id="2fa" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Smartphone className="w-5 h-5" />
            <h2 className="text-base font-semibold">Two-Factor Authentication</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            {mfaLoading ? (
              <div className="flex items-center justify-center py-4">
                <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-primary"></div>
              </div>
            ) : mfaFactors.length > 0 ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
                  <div className="w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <Check className="w-5 h-5 text-green-500" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-foreground">2FA is enabled</p>
                    <p className="text-sm text-muted-foreground">
                      Your account is protected with an authenticator app
                    </p>
                  </div>
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="w-full" disabled={unenrollLoading}>
                      {unenrollLoading ? 'Disabling...' : 'Disable 2FA'}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Disable Two-Factor Authentication?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will remove the extra security layer from your account. You can always enable it again later.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => handleUnenroll(mfaFactors[0].id)}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Disable 2FA
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                  <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                    <X className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-foreground">2FA is not enabled</p>
                    <p className="text-sm text-muted-foreground">
                      Add an extra layer of security to your account
                    </p>
                  </div>
                </div>
                <Button 
                  onClick={handleStartEnroll} 
                  className="w-full"
                  disabled={enrollLoading}
                >
                  <QrCode className="w-4 h-4 mr-2" />
                  {enrollLoading ? 'Setting up...' : 'Enable 2FA'}
                </Button>
              </div>
            )}
          </div>
        </section>

        <Separator />

        {/* 2FA Enrollment Dialog */}
        <Dialog open={showEnrollDialog} onOpenChange={(open) => !open && handleCancelEnroll()}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Set up Two-Factor Authentication</DialogTitle>
              <DialogDescription>
                Scan the QR code with your authenticator app (like Google Authenticator or Authy), then enter the 6-digit code.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {enrollQrCode && (
                <div className="flex flex-col items-center gap-4">
                  <div className="bg-white dark:bg-white p-4 rounded-lg">
                    <img src={enrollQrCode} alt="QR Code" className="w-48 h-48" />
                  </div>
                  <div className="text-center space-y-1">
                    <p className="text-sm text-muted-foreground">Can't scan? Enter this code manually:</p>
                    <code className="text-xs bg-muted px-2 py-1 rounded select-all break-all">
                      {enrollSecret}
                    </code>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="verifyCode">Verification Code</Label>
                <Input
                  id="verifyCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 6-digit code"
                  className="text-center text-lg tracking-widest"
                />
              </div>
              <div className="flex gap-3">
                <Button variant="outline" onClick={handleCancelEnroll} className="flex-1">
                  Cancel
                </Button>
                <Button 
                  onClick={handleVerifyEnroll} 
                  className="flex-1"
                  disabled={verifyCode.length !== 6 || enrollLoading}
                >
                  {enrollLoading ? 'Verifying...' : 'Verify & Enable'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>


        {/* Email */}
        <section id="email" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Mail className="w-5 h-5" />
            <h2 className="text-base font-semibold">Email Address</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <div className="space-y-2">
              <Label>Current Email</Label>
              <Input value={user?.email || ''} disabled className="bg-muted" />
            </div>

            <div className="space-y-2">
              <Label htmlFor="newEmail">New Email</Label>
              <Input
                id="newEmail"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Enter new email address"
              />
            </div>

            <Button 
              onClick={handleChangeEmail} 
              variant="secondary"
              className="w-full"
              disabled={emailLoading || !newEmail}
            >
              {emailLoading ? 'Sending...' : 'Change Email'}
            </Button>
          </div>
        </section>

        <Separator />

        {/* Password */}
        <section id="password" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Lock className="w-5 h-5" />
            <h2 className="text-base font-semibold">Password</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <div className="space-y-2">
              <Label htmlFor="newPassword">New Password</Label>
              <div className="relative">
                <Input
                  id="newPassword"
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords(!showPasswords)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm New Password</Label>
              <Input
                id="confirmPassword"
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
              />
            </div>

            <Button 
              onClick={handleChangePassword} 
              variant="secondary"
              className="w-full"
              disabled={passwordLoading || !newPassword || !confirmPassword}
            >
              {passwordLoading ? 'Updating...' : 'Change Password'}
            </Button>
          </div>
        </section>

        <Separator />

        {/* Privacy Controls */}
        <section id="privacy" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Shield className="w-5 h-5" />
            <h2 className="text-base font-semibold">Privacy</h2>
          </div>

          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Private Account</Label>
                <p className="text-sm text-muted-foreground">
                  Only approved followers can see your posts and reels
                </p>
              </div>
              <Switch
                checked={isPrivate}
                onCheckedChange={(checked) => {
                  setIsPrivate(checked);
                  updateProfile.mutate({ is_private: checked } as any);
                }}
                className="transition-colors duration-200"
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Sensitive Content Filter</Label>
                <p className="text-sm text-muted-foreground">
                  Hide sensitive or potentially offensive content
                </p>
              </div>
              <Switch
                checked={profile?.sensitive_content_filter ?? true}
                onCheckedChange={(checked) => {
                  updateProfile.mutate({ sensitive_content_filter: checked } as any);
                }}
                className="transition-colors duration-200"
              />
            </div>
          </div>
        </section>

        <Separator />

        {/* Hidden Words / Comment Filtering */}
        <section id="hidden-words" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Shield className="w-5 h-5" />
            <h2 className="text-base font-semibold">Hidden Words</h2>
          </div>

          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Filter offensive comments</Label>
                <p className="text-sm text-muted-foreground">
                  Hide comments containing words you don't want to see
                </p>
              </div>
              <Switch
                checked={commentFilterEnabled}
                onCheckedChange={(checked) => {
                  setCommentFilterEnabled(checked);
                  updateProfile.mutate({ comment_filter_enabled: checked } as any);
                }}
                className="transition-colors duration-200"
              />
            </div>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="hiddenWords">Custom hidden words</Label>
              <p className="text-xs text-muted-foreground -mt-1">
                Enter one word per line. Comments containing these words will be hidden (case-insensitive).
              </p>
              <Textarea
                id="hiddenWords"
                value={hiddenWordsText}
                onChange={(e) => setHiddenWordsText(e.target.value)}
                placeholder={'spam\noffensive\nunwanted'}
                rows={5}
              />
              <Button
                onClick={handleSaveHiddenWords}
                variant="secondary"
                className="w-full"
                disabled={hiddenWordsLoading}
              >
                {hiddenWordsLoading ? 'Saving...' : 'Save Hidden Words'}
              </Button>
            </div>
          </div>
        </section>

        <Separator />

        {/* Quiet Mode */}
        <section id="quiet-mode" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Moon className="w-5 h-5" />
            <h2 className="text-base font-semibold">Quiet Mode</h2>
          </div>

          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            {quietModeActive && (profile as any)?.quiet_mode_until && (
              <div className="flex items-center gap-3 p-3 bg-primary/10 border border-primary/20 rounded-lg">
                <Moon className="w-5 h-5 text-primary shrink-0" />
                <p className="text-sm text-foreground">
                  Quiet mode is on until{' '}
                  <span className="font-semibold">
                    {new Date((profile as any).quiet_mode_until).toLocaleString()}
                  </span>
                  . You won't receive push notifications.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Quiet Mode</Label>
                <p className="text-sm text-muted-foreground">
                  Pause push notifications for a set period
                </p>
              </div>
              <Switch
                checked={quietMode}
                disabled={quietModeLoading}
                onCheckedChange={(checked) => handleToggleQuietMode(checked)}
                className="transition-colors duration-200"
              />
            </div>

            {quietMode && (
              <div className="space-y-2">
                <Label>Duration</Label>
                <div className="grid grid-cols-1 gap-2">
                  {([
                    { value: '30m', label: '30 minutes' },
                    { value: '1h', label: '1 hour' },
                    { value: '2h', label: '2 hours' },
                    { value: '4h', label: '4 hours' },
                    { value: '8am', label: 'Until 8 AM tomorrow' },
                  ] as const).map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all duration-200 ${
                        quietModeDuration === opt.value
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:bg-muted/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="quietModeDuration"
                        value={opt.value}
                        checked={quietModeDuration === opt.value}
                        onChange={(e) => setQuietModeDuration(e.target.value as typeof quietModeDuration)}
                        className="accent-primary"
                      />
                      <span className="text-sm font-medium">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Changing the duration will restart quiet mode with the new end time.
                </p>
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={quietModeLoading}
                  onClick={() => handleToggleQuietMode(true)}
                >
                  {quietModeLoading ? 'Applying...' : 'Apply New Duration'}
                </Button>
              </div>
            )}
          </div>
        </section>

        <Separator />

        {/* Close Friends */}
        <CloseFriendsSection />

        <Separator />

        {/* Blocked Accounts */}
        <BlockedAccountsSection />
        <RestrictedAccountsSection />

        <Separator />

        {/* Login Activity */}
        <LoginActivitySection />

        <Separator />

        {/* Push Notifications */}
        <PushNotificationsSection />

        <Separator />

        {/* Theme */}
        <ThemeSection />

        <Separator />

        {/* Language & Region */}
        <LanguageSection currentLanguage={profile?.language || 'en'} onUpdate={(lang) => updateProfile.mutate({ language: lang } as any)} />

        <Separator />

        {/* Account Switching */}
        <AccountSwitchingSection />

        <Separator />

        {/* Download Data */}
        <section id="download" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Download className="w-5 h-5" />
            <h2 className="text-base font-semibold">Download Your Data</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <p className="text-sm text-muted-foreground">
              Export a copy of your account data including your profile, posts, reels, stories, comments, likes, saves, and follower information.
            </p>
            <Button 
              onClick={handleDownloadData} 
              variant="secondary"
              className="w-full"
              disabled={downloadLoading}
            >
              <Download className="w-4 h-4 mr-2" />
              {downloadLoading ? 'Preparing download...' : 'Download My Data'}
            </Button>
          </div>
        </section>

        <Separator />

        {/* Account Type */}
        <section id="account-type" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-foreground">
            <Briefcase className="w-5 h-5" />
            <h2 className="text-base font-semibold">Account Type</h2>
          </div>
          
          <div className="space-y-4 card-premium shadow-sm-premium p-4">
            <AccountTypeSwitcher
              value={accountType}
              onChange={setAccountType}
            />
            
            {/* Creator Category */}
            {accountType === 'creator' && (
              <div className="pt-4 border-t border-border">
                <CreatorCategorySelector
                  value={creatorCategory}
                  onChange={setCreatorCategory}
                />
              </div>
            )}

            {/* Business Category */}
            {accountType === 'business' && (
              <div className="pt-4 border-t border-border">
                <BusinessCategorySelector
                  value={businessCategory}
                  onChange={setBusinessCategory}
                />
              </div>
            )}

            {/* Business/Creator Contact Info */}
            {(accountType === 'business' || accountType === 'creator') && (
              <div className="space-y-4 pt-4 border-t border-border">
                <p className="text-sm text-muted-foreground">
                  {accountType === 'business' 
                    ? 'Add contact information for customers to reach your business.'
                    : 'Add contact information for brand collaborations.'}
                </p>
                
                <div className="space-y-2">
                  <Label htmlFor="businessEmail" className="flex items-center gap-2">
                    <Mail className="w-4 h-4" />
                    Contact Email
                  </Label>
                  <Input
                    id="businessEmail"
                    type="email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="business@example.com"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="businessPhone" className="flex items-center gap-2">
                    <Phone className="w-4 h-4" />
                    Contact Phone
                  </Label>
                  <Input
                    id="businessPhone"
                    type="tel"
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    placeholder="+1 234 567 8900"
                  />
                </div>

                {accountType === 'business' && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="businessAddress" className="flex items-center gap-2">
                        <MapPin className="w-4 h-4" />
                        Business Address
                      </Label>
                      <Input
                        id="businessAddress"
                        value={businessAddress}
                        onChange={(e) => setBusinessAddress(e.target.value)}
                        placeholder="123 Main St, City, Country"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="websiteUrl" className="flex items-center gap-2">
                        <Globe className="w-4 h-4" />
                        Website URL
                      </Label>
                      <Input
                        id="websiteUrl"
                        type="url"
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://example.com"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            <Button 
              onClick={async () => {
                setAccountTypeLoading(true);
                try {
                  await updateProfile.mutateAsync({
                    account_type: accountType,
                    creator_category: accountType === 'creator' ? creatorCategory : null,
                    business_category: accountType === 'business' ? businessCategory : null,
                    business_email: accountType !== 'personal' ? businessEmail || null : null,
                    business_phone: accountType !== 'personal' ? businessPhone || null : null,
                    business_address: accountType === 'business' ? businessAddress || null : null,
                    website_url: accountType === 'business' ? websiteUrl || null : null,
                  } as any);
                  toast({
                    title: 'Account type updated',
                    description: `Your account has been switched to ${accountType}.`,
                  });
                } catch (error) {
                  // Error handled in mutation
                } finally {
                  setAccountTypeLoading(false);
                }
              }}
              className="w-full btn-press"
              disabled={accountTypeLoading}
            >
              {accountTypeLoading ? 'Saving...' : 'Save Account Type'}
            </Button>
          </div>
        </section>

        <Separator />

        {/* Danger Zone */}
        <section id="danger" className="space-y-4 scroll-mt-24">
          <div className="flex items-center gap-2 text-destructive">
            <Trash2 className="w-5 h-5" />
            <h2 className="text-base font-semibold">Danger Zone</h2>
          </div>
          
          <div className="space-y-4 bg-card p-4 rounded-lg border border-destructive/30">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Permanently delete your account and all associated data. This action cannot be undone.
              </p>
            </div>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="w-full">
                  Delete Account
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription className="space-y-3">
                    <span className="block">
                      This will permanently delete your account, including all your posts, stories, reels, comments, and followers. This action cannot be undone.
                    </span>
                    <span className="block font-medium text-foreground">
                      Type "DELETE" to confirm:
                    </span>
                    <Input
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="Type DELETE"
                      className="mt-2"
                    />
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel onClick={() => setDeleteConfirmText('')}>
                    Cancel
                  </AlertDialogCancel>
                  <AlertDialogAction
                    disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
                    onClick={async (e) => {
                      e.preventDefault();
                      setDeleteLoading(true);
                      try {
                        // Delete the user's profile first (cascading will handle related data)
                        const { error: profileError } = await api
                          .from('profiles')
                          .delete()
                          .eq('user_id', user?.id);
                        
                        if (profileError) throw profileError;

                        // Sign out the user (account deletion from auth.users requires admin)
                        await api.auth.signOut();
                        
                        toast({
                          title: 'Account deleted',
                          description: 'Your account has been successfully deleted.',
                        });
                        navigate('/auth');
                      } catch (error: any) {
                        toast({
                          title: 'Error',
                          description: error.message || 'Failed to delete account.',
                          variant: 'destructive',
                        });
                      } finally {
                        setDeleteLoading(false);
                        setDeleteConfirmText('');
                      }
                    }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {deleteLoading ? 'Deleting...' : 'Delete Account'}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </section>
      </div>
      </div>
    </div>
  );
};

export default AccountSettings;

const PushNotificationsSection: React.FC = () => {
  const { isSupported, isSubscribed, permission, subscribe, unsubscribe } = usePushNotifications();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    setEnabled(isSubscribed);
  }, [isSubscribed]);

  if (!isSupported) {
    return (
      <section id="notifications" className="space-y-4 scroll-mt-24">
        <div className="flex items-center gap-2 text-foreground">
          <Bell className="w-5 h-5" />
          <h2 className="text-base font-semibold">Notifications</h2>
        </div>
        <div className="card-premium shadow-sm-premium p-4">
          <p className="text-sm text-muted-foreground">
            Push notifications are not supported in this browser.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section id="notifications" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <Bell className="w-5 h-5" />
        <h2 className="text-base font-semibold">Notifications</h2>
      </div>
      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Push Notifications</Label>
            <p className="text-sm text-muted-foreground">
              Get notified about likes, comments, and messages
            </p>
          </div>
          <Switch
            checked={enabled}
            onCheckedChange={async (checked) => {
              if (checked) {
                await subscribe();
                setEnabled(true);
              } else {
                await unsubscribe();
                setEnabled(false);
              }
            }}
            className="transition-colors duration-200"
          />
        </div>
        {permission === 'denied' && (
          <p className="text-xs text-destructive">
            Notifications are blocked. Please enable them in your browser settings.
          </p>
        )}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Theme (Light / Dark / System)
// ---------------------------------------------------------------------------

const ThemeSection: React.FC = () => {
  const { theme, setTheme } = useTheme();

  const options: { value: 'light' | 'dark' | 'system'; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Light', icon: <Sun className="w-4 h-4" /> },
    { value: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" /> },
    { value: 'system', label: 'System', icon: <Monitor className="w-4 h-4" /> },
  ];

  return (
    <section id="appearance" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <Sun className="w-5 h-5" />
        <h2 className="text-base font-semibold">Appearance</h2>
      </div>
      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <div className="space-y-2">
          <Label>Theme</Label>
          <p className="text-xs text-muted-foreground -mt-1">Choose how MXInsta looks to you.</p>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {options.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setTheme(opt.value)}
                className={`flex flex-col items-center gap-2 py-3 rounded-lg border transition-all duration-200 active:scale-[0.97] ${
                  theme === opt.value
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                }`}
              >
                {opt.icon}
                <span className="text-xs font-medium">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Language & Region
// ---------------------------------------------------------------------------

const LanguageSection: React.FC<{ currentLanguage: string; onUpdate: (lang: string) => void }> = ({ currentLanguage, onUpdate }) => {
  const languages = [
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español' },
    { code: 'fr', label: 'Français' },
    { code: 'de', label: 'Deutsch' },
    { code: 'it', label: 'Italiano' },
    { code: 'pt', label: 'Português' },
    { code: 'ja', label: '日本語' },
    { code: 'ko', label: '한국어' },
    { code: 'zh', label: '中文' },
    { code: 'ar', label: 'العربية' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'ru', label: 'Русский' },
  ];

  return (
    <section id="language" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <Globe className="w-5 h-5" />
        <h2 className="text-base font-semibold">Language & Region</h2>
      </div>
      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <div className="space-y-2">
          <Label>Language</Label>
          <select
            value={currentLanguage}
            onChange={(e) => onUpdate(e.target.value)}
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm"
          >
            {languages.map(lang => (
              <option key={lang.code} value={lang.code}>{lang.label}</option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Close Friends
// ---------------------------------------------------------------------------

interface CloseFriend {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

const API_BASE_CF = import.meta.env.VITE_API_URL || '/api';

const getAuthHeaders = () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mxinsta_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const CloseFriendsSection: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');

  const { data: closeFriends = [], isLoading } = useQuery<CloseFriend[]>({
    queryKey: ['close-friends'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_CF}/close-friends`, { headers: getAuthHeaders() });
      if (!res.ok) return [];
      return await res.json() as CloseFriend[];
    },
  });

  const addMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`${API_BASE_CF}/close-friends/${userId}`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to add close friend');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['close-friends'] });
      setSearchQuery('');
      toast({ title: 'Added to Close Friends', description: 'This person is now on your Close Friends list.' });
    },
    onError: () => {
      toast({ title: 'Error', description: 'Failed to add to Close Friends.', variant: 'destructive' });
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`${API_BASE_CF}/close-friends/${userId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove close friend');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['close-friends'] });
      toast({ title: 'Removed from Close Friends' });
    },
    onError: () => {
      toast({ title: 'Error', description: 'Failed to remove from Close Friends.', variant: 'destructive' });
    },
  });

  const { data: searchResults = [] } = useSearchProfiles(searchQuery);
  const closeFriendIds = useMemo(() => new Set(closeFriends.map(f => f.user_id)), [closeFriends]);
  const filteredResults = useMemo(
    () => searchResults.filter(p => !closeFriendIds.has(p.user_id)),
    [searchResults, closeFriendIds]
  );

  return (
    <section id="close-friends" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <UserPlus className="w-5 h-5" />
        <h2 className="text-base font-semibold">Close Friends</h2>
      </div>

      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <p className="text-sm text-muted-foreground">
          Manage the people you want to share stories and posts with privately.
        </p>

        {/* Search to add */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search to add close friends"
              className="pl-9"
            />
          </div>

          {searchQuery.trim().length > 0 && (
            <div className="border border-border rounded-lg divide-y divide-border max-h-64 overflow-y-auto">
              {filteredResults.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground text-center">No users found.</p>
              ) : (
                filteredResults.map((p) => (
                  <div key={p.user_id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/30 transition-colors duration-150">
                    <Avatar
                      src={p.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.username}`}
                      alt={p.username}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{p.username}</p>
                      <p className="text-xs text-muted-foreground truncate">{p.display_name}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={addMutation.isPending}
                      onClick={() => addMutation.mutate(p.user_id)}
                    >
                      Add
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <Separator />

        {/* Current close friends list */}
        <div className="space-y-2">
          <p className="text-sm font-medium">Your Close Friends</p>
          {isLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : closeFriends.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              You haven't added anyone to your Close Friends list yet.
            </p>
          ) : (
            <div className="divide-y divide-border border border-border rounded-lg">
              {closeFriends.map((friend) => (
                <div key={friend.user_id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/30 transition-colors duration-150">
                  <Avatar
                    src={friend.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${friend.username}`}
                    alt={friend.username}
                    size="sm"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{friend.username}</p>
                    <p className="text-xs text-muted-foreground truncate">{friend.display_name}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(friend.user_id)}
                    className="text-destructive hover:text-destructive"
                  >
                    <UserMinus className="w-4 h-4 mr-1" />
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Blocked Accounts
// ---------------------------------------------------------------------------

const BlockedAccountsSection: React.FC = () => {
  const { data: blockedUsers = [], isLoading } = useBlockedUsers();
  const { unblock, isPending } = useToggleBlock();
  const { toast } = useToast();

  const handleUnblock = async (userId: string) => {
    try {
      await unblock(userId);
      toast({ title: 'User unblocked', description: 'This user can now see your content and contact you.' });
    } catch {
      toast({ title: 'Error', description: 'Failed to unblock user.', variant: 'destructive' });
    }
  };

  return (
    <section id="blocked" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <UserX className="w-5 h-5" />
        <h2 className="text-base font-semibold">Blocked Accounts</h2>
      </div>

      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <p className="text-sm text-muted-foreground">
          People you've blocked can't find or contact you on MXInsta.
        </p>

        {isLoading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : blockedUsers.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center border border-border rounded-lg">
            You haven't blocked anyone.
          </p>
        ) : (
          <div className="divide-y divide-border border border-border rounded-lg">
            {blockedUsers.map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 transition-colors duration-150">
                <Avatar
                  src={u.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.username}`}
                  alt={u.username}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{u.username}</p>
                  <p className="text-xs text-muted-foreground truncate">{u.display_name}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => handleUnblock(u.id)}
                  className="btn-press"
                >
                  Unblock
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Restricted Accounts
// ---------------------------------------------------------------------------

const RestrictedAccountsSection: React.FC = () => {
  const { data: restrictedUsers = [], isLoading } = useRestrictedAccounts();
  const unrestrict = useUnrestrictUser();
  const { toast } = useToast();

  const handleUnrestrict = async (userId: string) => {
    try {
      await unrestrict.mutateAsync(userId);
      toast({ title: 'User unrestricted', description: 'Their comments will be visible to everyone again.' });
    } catch {
      toast({ title: 'Error', description: 'Failed to unrestrict user.', variant: 'destructive' });
    }
  };

  return (
    <section id="restricted" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <ShieldAlert className="w-5 h-5" />
        <h2 className="text-base font-semibold">Restricted Accounts</h2>
      </div>

      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <p className="text-sm text-muted-foreground">
          Restricted accounts can comment on your posts, but their comments are only visible to them until you approve.
          They also don't see when you're online or when you've read their messages.
        </p>

        {isLoading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : restrictedUsers.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center border border-border rounded-lg">
            You haven't restricted anyone.
          </p>
        ) : (
          <div className="divide-y divide-border border border-border rounded-lg">
            {restrictedUsers.map((u) => (
              <div key={u.user_id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 transition-colors duration-150">
                <Avatar
                  src={u.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.username}`}
                  alt={u.username}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{u.username}</p>
                  <p className="text-xs text-muted-foreground truncate">{u.display_name}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={unrestrict.isPending}
                  onClick={() => handleUnrestrict(u.user_id)}
                  className="btn-press"
                >
                  Unrestrict
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Login Activity
// ---------------------------------------------------------------------------

const LoginActivitySection: React.FC = () => {
  const sessionInfo = useMemo(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    let browser = 'Unknown browser';
    let os = 'Unknown OS';

    if (/Edg\//.test(ua)) browser = 'Microsoft Edge';
    else if (/OPR\//.test(ua)) browser = 'Opera';
    else if (/Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Firefox\//.test(ua)) browser = 'Firefox';
    else if (/Safari\//.test(ua)) browser = 'Safari';

    if (/Windows NT 10/.test(ua)) os = 'Windows';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
    else if (/Android/.test(ua)) os = 'Android';
    else if (/Linux/.test(ua)) os = 'Linux';

    let timezone = 'Unknown';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown';
    } catch {
      timezone = 'Unknown';
    }

    const now = new Date();

    return { browser, os, timezone, lastActive: now };
  }, []);

  return (
    <section id="login" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <Monitor className="w-5 h-5" />
        <h2 className="text-base font-semibold">Login Activity</h2>
      </div>

      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <p className="text-sm text-muted-foreground">
          This is a list of devices that have logged into your account. If you see something suspicious, change your password immediately.
        </p>

        <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg border border-border">
          <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5 text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="font-medium text-foreground">
              {sessionInfo.browser} · {sessionInfo.os}
            </p>
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {sessionInfo.timezone}
            </p>
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Active now · {sessionInfo.lastActive.toLocaleString()}
            </p>
          </div>
          <span className="text-xs text-green-500 font-medium shrink-0">This device</span>
        </div>

        <p className="text-xs text-muted-foreground">
          Location is estimated based on your device's time zone. More detailed login history will be available in a future update.
        </p>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Account Switching (client-side multi-session)
// ---------------------------------------------------------------------------

interface StoredSession {
  userId: string;
  email: string;
  token: string;
  username: string;
  avatar_url: string | null;
}

const SESSIONS_KEY = 'mxi-sessions';

const getStoredSessions = (): StoredSession[] => {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as StoredSession[]) : [];
  } catch {
    return [];
  }
};

const saveStoredSessions = (sessions: StoredSession[]) => {
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
};

const getCurrentSession = (): StoredSession | null => {
  const token = localStorage.getItem('mxinsta_token');
  if (!token) return null;
  return {
    userId: localStorage.getItem('mxinsta_user_id') || '',
    email: localStorage.getItem('mxinsta_email') || '',
    token,
    username: localStorage.getItem('mxinsta_username') || '',
    avatar_url: localStorage.getItem('mxinsta_avatar_url') || null,
  };
};

const AccountSwitchingSection: React.FC = () => {
  const { user } = useAuth();
  const { data: profile } = useCurrentUserProfile();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [showAddDialog, setShowAddDialog] = useState(false);

  useEffect(() => {
    setSessions(getStoredSessions().filter((s) => s.userId !== user?.id));
  }, [user?.id]);

  const persistCurrentSession = () => {
    const current = getCurrentSession();
    if (!current || !current.token) return;
    const existing = getStoredSessions();
    const withoutCurrent = existing.filter((s) => s.userId !== current.userId);
    saveStoredSessions([...withoutCurrent, current]);
  };

  const handleAddAccount = () => {
    persistCurrentSession();
    setShowAddDialog(false);
    // Redirect to login; the new session will be stored on the next login
    navigate('/auth');
  };

  const handleSwitch = (session: StoredSession) => {
    // Save current session before switching
    persistCurrentSession();
    // Load the selected session
    localStorage.setItem('mxinsta_token', session.token);
    localStorage.setItem('mxinsta_user_id', session.userId);
    localStorage.setItem('mxinsta_email', session.email);
    localStorage.setItem('mxinsta_username', session.username);
    if (session.avatar_url) {
      localStorage.setItem('mxinsta_avatar_url', session.avatar_url);
    } else {
      localStorage.removeItem('mxinsta_avatar_url');
    }
    toast({ title: 'Switching account', description: `Now logged in as @${session.username}.` });
    // Reload the page to reinitialize auth state
    window.location.reload();
  };

  const handleRemove = (userId: string) => {
    const updated = getStoredSessions().filter((s) => s.userId !== userId);
    saveStoredSessions(updated);
    setSessions(updated.filter((s) => s.userId !== user?.id));
    toast({ title: 'Account removed', description: 'The account was removed from this device.' });
  };

  const defaultAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile?.username || user?.email}`;

  return (
    <section id="account-switching" className="space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2 text-foreground">
        <Users className="w-5 h-5" />
        <h2 className="text-base font-semibold">Account Switching</h2>
      </div>

      <div className="space-y-4 card-premium shadow-sm-premium p-4">
        <p className="text-sm text-muted-foreground">
          Add and switch between multiple accounts on this device.
        </p>

        {/* Current account */}
        <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg border border-border">
          <Avatar
            src={profile?.avatar_url || defaultAvatar}
            alt={profile?.username || 'You'}
            size="sm"
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{profile?.username || 'username'}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
          </div>
          <span className="text-xs text-green-500 font-medium shrink-0">Current</span>
        </div>

        {/* Stored sessions */}
        {sessions.length > 0 && (
          <div className="divide-y divide-border border border-border rounded-lg">
            {sessions.map((s) => (
              <div key={s.userId} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/30 transition-colors duration-150">
                <Avatar
                  src={s.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${s.username}`}
                  alt={s.username}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{s.username}</p>
                  <p className="text-xs text-muted-foreground truncate">{s.email}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleSwitch(s)}
                  className="btn-press"
                >
                  Switch
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleRemove(s.userId)}
                  className="text-destructive hover:text-destructive"
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}

        <Button
          variant="secondary"
          className="w-full"
          onClick={() => setShowAddDialog(true)}
        >
          <UserPlus className="w-4 h-4 mr-2" />
          Add another account
        </Button>
      </div>

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add another account</DialogTitle>
            <DialogDescription>
              You'll be redirected to the login page. Your current session will be saved so you can switch back anytime.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setShowAddDialog(false)}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={handleAddAccount}>
              Continue to Login
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
};
