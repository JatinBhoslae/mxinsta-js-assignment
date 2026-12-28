import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { Info } from 'lucide-react';
import { z } from 'zod';

const emailSchema = z.string().email('Please enter a valid email address');
const passwordSchema = z.string().min(6, 'Password must be at least 6 characters');
const usernameSchema = z.string().min(3, 'Username must be at least 3 characters').max(30, 'Username must be less than 30 characters').regex(/^[a-zA-Z0-9._]+$/, 'Username can only contain letters, numbers, periods, and underscores');

const DEMO_ACCOUNTS = [
  { label: 'Demo User', email: 'demo@mxinsta.com', password: 'demo123' },
  { label: 'Creator Pro', email: 'creator@mxinsta.com', password: 'creator123' },
  { label: 'Admin', email: 'admin@mxinsta.com', password: 'admin123' },
] as const;

const LOGIN_INPUT =
  'h-11 w-full rounded-[12px] border border-[#363636] !bg-[#121212] px-3.5 text-[14px] text-white shadow-none placeholder:text-[#8e8e8e] focus-visible:border-[#a8a8a8] focus-visible:outline-none focus-visible:ring-0';

const HeartSticker = ({ className = '', size = 42 }: { className?: string; size?: number }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <linearGradient id="mx-heart" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stopColor="#F05000" />
        <stop offset="35%" stopColor="#F02828" />
        <stop offset="70%" stopColor="#F00050" />
        <stop offset="100%" stopColor="#5000A0" />
      </linearGradient>
    </defs>
    <path
      fill="url(#mx-heart)"
      d="M24 41.2c-.6 0-1.2-.2-1.7-.6C14.4 34.7 8 28.9 8 21.6 8 16.4 12 12.6 16.8 12.6c2.7 0 5.2 1.3 6.7 3.4 1.5-2.1 4-3.4 6.7-3.4C35 12.6 39 16.4 39 21.6c0 7.3-6.4 13.1-14.3 19-.5.4-1.1.6-1.7.6z"
    />
  </svg>
);

const LoginCollage = () => (
  <div className="auth-collage relative mx-auto h-[390px] w-[540px] max-w-full">
    <div
      className="absolute left-[18px] top-[78px] h-[168px] w-[118px] overflow-hidden rounded-[22px] shadow-[0_18px_40px_rgba(0,0,0,.55)] ring-1 ring-white/10"
      style={{ transform: 'rotate(-14deg) translateZ(-40px)' }}
    >
      <img src="/login/woman-portrait.jpg" alt="" className="h-full w-full object-cover" />
    </div>

    <div
      className="absolute left-[92px] top-[28px] h-[188px] w-[132px] overflow-hidden rounded-[22px] shadow-[0_18px_40px_rgba(0,0,0,.55)] ring-1 ring-white/10"
      style={{ transform: 'rotate(-7deg) translateZ(-10px)' }}
    >
      <img src="/login/weekend-moment.jpg" alt="" className="h-full w-full object-cover object-bottom" />
    </div>

    <div
      className="absolute left-[168px] top-[46px] z-20 h-[292px] w-[198px] overflow-hidden rounded-[26px] shadow-[0_24px_50px_rgba(0,0,0,.65)] ring-1 ring-white/15"
      style={{ transform: 'rotate(2deg) translateZ(30px)' }}
    >
      <img src="/login/group-friends.jpg" alt="" className="h-full w-full object-cover object-center" />
      <div className="absolute inset-x-3 top-3 flex gap-1">
        <span className="h-[3px] flex-1 rounded-full bg-white/90" />
        <span className="h-[3px] flex-1 rounded-full bg-white/35" />
        <span className="h-[3px] flex-1 rounded-full bg-white/35" />
      </div>
      <div className="absolute inset-x-4 bottom-4 flex items-center gap-2">
        <div className="h-8 flex-1 rounded-full border border-white/70 bg-black/20" />
        <HeartSticker size={22} />
      </div>
    </div>

    <div
      className="absolute right-[78px] top-[38px] h-[176px] w-[124px] overflow-hidden rounded-[22px] shadow-[0_18px_40px_rgba(0,0,0,.55)] ring-1 ring-white/10"
      style={{ transform: 'rotate(9deg) translateZ(-8px)' }}
    >
      <img src="/login/selfie-smile.jpg" alt="" className="h-full w-full object-cover" />
    </div>

    <div
      className="absolute right-[8px] top-[118px] h-[158px] w-[112px] overflow-hidden rounded-[22px] shadow-[0_18px_40px_rgba(0,0,0,.55)] ring-1 ring-white/10"
      style={{ transform: 'rotate(16deg) translateZ(-30px)' }}
    >
      <img src="/login/man-portrait.jpg" alt="" className="h-full w-full object-cover object-top" />
    </div>

    <div
      className="absolute bottom-[18px] left-[48px] h-[128px] w-[128px] overflow-hidden rounded-[20px] shadow-[0_16px_32px_rgba(0,0,0,.5)] ring-1 ring-white/10"
      style={{ transform: 'rotate(-10deg)' }}
    >
      <img src="/login/friends-outdoor.jpg" alt="" className="h-full w-full object-cover" />
    </div>

    <HeartSticker className="absolute left-[6px] top-[168px] z-30 drop-shadow-lg" size={46} />

    <div className="absolute left-[78px] top-[18px] z-30 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[22px] shadow-lg">
      😍
    </div>
    <div className="absolute right-[148px] top-[8px] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-[#1a1a1a] text-[20px] shadow-lg ring-1 ring-white/10">
      🤯
    </div>
    <div className="absolute right-[36px] top-[86px] z-30 rounded-full bg-[#22c55e] px-2.5 py-1 text-[12px] font-semibold text-black shadow-lg">
      Hehe
    </div>
    <div className="absolute bottom-[42px] right-[22px] z-30 h-[72px] w-[72px] overflow-hidden rounded-full shadow-xl ring-2 ring-white/80">
      <img src="/login/food-bowl.jpg" alt="" className="h-full w-full object-cover" />
    </div>
    <div className="absolute bottom-[8px] left-[168px] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[20px] shadow-lg">
      😭
    </div>
  </div>
);

const Auth = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Forgot-password dialog state
  const [showForgotDialog, setShowForgotDialog] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  // Dev-mode completion step: the backend returns a reset token directly,
  // so we can finish the reset in-app instead of via email.
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [isCompletingReset, setIsCompletingReset] = useState(false);

  const closeForgotDialog = () => {
    setShowForgotDialog(false);
    setResetToken(null);
    setNewPassword('');
  };

  const handleSendReset = async () => {
    const trimmed = forgotEmail.trim();
    if (!trimmed) return;
    setIsSendingReset(true);
    try {
      const { data, error } = await api.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;
      const token = (data as any)?.reset_token;
      if (token) {
        // Dev mode: continue straight to setting a new password.
        setResetToken(token);
      } else {
        toast({
          title: 'Check your email',
          description: 'We sent password reset instructions to that address if an account exists for it.',
        });
        closeForgotDialog();
        setForgotEmail('');
      }
    } catch (error: any) {
      toast({
        title: "Couldn't send reset email",
        description: error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleCompleteReset = async () => {
    if (!resetToken) return;
    if (newPassword.length < 6) {
      toast({
        title: 'Password too short',
        description: 'Password must be at least 6 characters.',
        variant: 'destructive',
      });
      return;
    }
    setIsCompletingReset(true);
    try {
      const { error } = await api.auth.resetPasswordForToken(resetToken, newPassword);
      if (error) throw error;
      toast({
        title: 'Password updated',
        description: 'Your password has been reset. You can now sign in.',
      });
      setForgotEmail('');
      closeForgotDialog();
    } catch (error: any) {
      toast({
        title: "Couldn't reset password",
        description: error.message || 'The reset link may have expired. Request a new one.',
        variant: 'destructive',
      });
    } finally {
      setIsCompletingReset(false);
    }
  };

  const { signIn, signUp, user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (user) {
      navigate('/');
    }
  }, [user, navigate]);

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (isLogin) {
      if (!emailOrUsername.trim()) {
        newErrors.emailOrUsername = 'Email or username is required';
      }
    } else {
      const emailResult = emailSchema.safeParse(email);
      if (!emailResult.success) {
        newErrors.email = emailResult.error.errors[0].message;
      }

      const usernameResult = usernameSchema.safeParse(username);
      if (!usernameResult.success) {
        newErrors.username = usernameResult.error.errors[0].message;
      }

      if (!displayName.trim()) {
        newErrors.displayName = 'Full name is required';
      }
    }

    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      newErrors.password = passwordResult.error.errors[0].message;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsLoading(true);

    try {
      if (isLogin) {
        // The auth backend resolves either an email or a username, so we
        // pass the raw identifier through as-is.
        const { error } = await signIn(
          emailOrUsername.trim(),
          password
        );

        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            toast({
              title: 'Login failed',
              description: 'Sorry, your password was incorrect. Please double-check your password.',
              variant: 'destructive',
            });
          } else {
            toast({
              title: 'Login failed',
              description: error.message,
              variant: 'destructive',
            });
          }
        }
      } else {
        const { error } = await signUp(email, password, username, displayName);
        if (error) {
          if (error.message.includes('User already registered')) {
            toast({
              title: 'Sign up failed',
              description: 'Another account is using the same email.',
              variant: 'destructive',
            });
          } else {
            toast({
              title: 'Sign up failed',
              description: error.message,
              variant: 'destructive',
            });
          }
        } else {
          toast({
            title: 'Welcome to MXInsta!',
            description: 'Your account has been created successfully.',
          });
        }
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'An unexpected error occurred. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const fieldsFilled = isLogin
    ? Boolean(emailOrUsername && password)
    : Boolean(email && displayName && username && password);

  return (
    <div className="auth-login-page flex min-h-[100dvh] flex-col bg-black text-white">
      <div className="flex min-h-0 flex-1">
        {/* Desktop hero */}
        <section className="relative hidden min-w-0 flex-1 lg:flex lg:flex-col">
          <div className="absolute left-8 top-7 z-10 flex items-center gap-2.5">
            <img src="/icon.png" alt="" className="h-9 w-9 rounded-lg object-cover" />
            <span className="text-[26px] font-semibold tracking-tight">MXInsta</span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center px-10 pb-6 pt-16">
            <h1 className="mb-10 max-w-[560px] text-center text-[42px] font-semibold leading-[1.12] tracking-[-0.03em] xl:text-[52px]">
              See everyday
              <br />
              moments from your
              <br />
              <span className="auth-headline-gradient">close friends.</span>
            </h1>
            <LoginCollage />
          </div>
        </section>

        <div className="hidden w-px bg-[#262626] lg:block" aria-hidden="true" />

        {/* Login / signup panel */}
        <section className="flex w-full flex-col bg-black lg:w-[420px] lg:min-w-[400px] lg:bg-[#0c0c0c]">
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-8 py-8 lg:px-10">
            <div className="w-full max-w-[350px]">
              <div className="mb-8 flex flex-col items-center lg:hidden">
                <img src="/icon.png" alt="MXInsta" className="mb-3 h-14 w-14 rounded-xl object-cover" />
                <span className="text-2xl font-semibold tracking-tight">MXInsta</span>
              </div>

              <h2 className="mb-5 text-left text-[16px] font-normal text-white">
                {isLogin ? 'Log in to MXInsta' : 'Sign up'}
              </h2>

              {!isLogin && (
                <p className="mb-4 text-center text-[15px] font-semibold leading-5 text-[#a8a8a8]">
                  Sign up to see photos and videos from your friends.
                </p>
              )}

              <form onSubmit={handleSubmit} className="w-full space-y-2">
                {!isLogin ? (
                  <>
                    <div>
                      <Input
                        type="email"
                        placeholder="Mobile Number or Email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={`${LOGIN_INPUT} ${errors.email ? 'error-glow' : ''}`}
                      />
                      {errors.email && <p className="mt-1 text-xs text-[#F02828]">{errors.email}</p>}
                    </div>

                    <div>
                      <Input
                        type="text"
                        placeholder="Full Name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className={`${LOGIN_INPUT} ${errors.displayName ? 'error-glow' : ''}`}
                      />
                      {errors.displayName && <p className="mt-1 text-xs text-[#F02828]">{errors.displayName}</p>}
                    </div>

                    <div>
                      <Input
                        type="text"
                        placeholder="Username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase())}
                        className={`${LOGIN_INPUT} ${errors.username ? 'error-glow' : ''}`}
                      />
                      {errors.username && <p className="mt-1 text-xs text-[#F02828]">{errors.username}</p>}
                    </div>

                    <div className="relative">
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${LOGIN_INPUT} pr-12 ${errors.password ? 'error-glow' : ''}`}
                      />
                      {password && (
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white hover:opacity-60"
                        >
                          {showPassword ? 'Hide' : 'Show'}
                        </button>
                      )}
                      {errors.password && <p className="mt-1 text-xs text-[#F02828]">{errors.password}</p>}
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <Input
                        type="text"
                        placeholder="Phone number, username, or email"
                        value={emailOrUsername}
                        onChange={(e) => setEmailOrUsername(e.target.value)}
                        autoComplete="username"
                        className={`${LOGIN_INPUT} ${errors.emailOrUsername ? 'error-glow' : ''}`}
                      />
                      {errors.emailOrUsername && <p className="mt-1 text-xs text-[#F02828]">{errors.emailOrUsername}</p>}
                    </div>

                    <div className="relative">
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        className={`${LOGIN_INPUT} pr-12 ${errors.password ? 'error-glow' : ''}`}
                      />
                      {password && (
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white hover:opacity-60"
                        >
                          {showPassword ? 'Hide' : 'Show'}
                        </button>
                      )}
                      {errors.password && <p className="mt-1 text-xs text-[#F02828]">{errors.password}</p>}
                    </div>
                  </>
                )}

                <div className="pt-2">
                  <Button
                    type="submit"
                    className="h-11 w-full rounded-[10px] bg-[#F05000] text-sm font-semibold text-white hover:bg-[#d94800] disabled:opacity-40"
                    disabled={isLoading || !fieldsFilled}
                  >
                    {isLoading ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                        <span>{isLogin ? 'Logging in' : 'Signing up'}</span>
                      </>
                    ) : (
                      isLogin ? 'Log in' : 'Sign up'
                    )}
                  </Button>
                </div>
              </form>

              {isLogin && (
                <>
                  <div className="my-5 flex w-full items-center gap-4">
                    <div className="flex-1 border-t border-[#363636]" />
                    <span className="text-[13px] font-semibold tracking-wider text-[#a8a8a8]">OR</span>
                    <div className="flex-1 border-t border-[#363636]" />
                  </div>

                  <button
                    type="button"
                    className="mb-5 flex w-full items-center justify-center gap-2 text-sm font-semibold text-white hover:opacity-80"
                  >
                    <svg className="h-5 w-5 text-[#4b6cb7]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M9.945 22v-8.834H7V9.485h2.945V6.54c0-3.043 1.926-4.54 4.64-4.54 1.3 0 2.418.097 2.744.14v3.18h-1.883c-1.476 0-1.762.703-1.762 1.733v2.432h3.522l-.459 3.68h-3.063V22H9.945z" />
                    </svg>
                    Log in with Facebook
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowForgotDialog(true)}
                    className="mx-auto mb-5 block text-xs text-[#e0e0e0] hover:opacity-70"
                  >
                    Forgot password?
                  </button>

                  <div className="mb-5 rounded-xl border border-[#2a2a2a] bg-[#141414] p-3">
                    <div className="mb-2 flex items-center justify-center gap-1.5">
                      <Info className="h-3.5 w-3.5 text-[#8e8e8e]" />
                      <p className="text-[11px] font-semibold text-[#a8a8a8]">
                        Demo accounts — click to autofill
                      </p>
                    </div>
                    <div className="space-y-1">
                      {DEMO_ACCOUNTS.map((cred) => (
                        <button
                          key={cred.email}
                          type="button"
                          onClick={() => {
                            setEmailOrUsername(cred.email);
                            setPassword(cred.password);
                            setErrors({});
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] hover:bg-white/5"
                        >
                          <span className="font-semibold text-white">{cred.label}</span>
                          <span className="tabular-nums text-[#a8a8a8]">{cred.email} / {cred.password}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {!isLogin && (
                <p className="mt-4 text-center text-xs leading-4 text-[#a8a8a8]">
                  People who use our service may have uploaded your contact information to MXInsta.{' '}
                  <a href="#" className="text-[#e0e0e0]">Learn More</a>
                  <br /><br />
                  By signing up, you agree to our{' '}
                  <a href="#" className="text-[#e0e0e0]">Terms</a>,{' '}
                  <a href="#" className="text-[#e0e0e0]">Privacy Policy</a> and{' '}
                  <a href="#" className="text-[#e0e0e0]">Cookies Policy</a>.
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsLogin(!isLogin);
                  setErrors({});
                  setPassword('');
                }}
                className="mt-4 flex h-11 w-full items-center justify-center rounded-[10px] border border-[#555] text-sm font-semibold text-white hover:bg-white/5"
              >
                {isLogin ? 'Create new account' : 'Log in'}
              </button>

              <p className="mt-8 text-center text-xs tracking-wide text-[#a8a8a8]">from MXInsta</p>
            </div>
          </div>
        </section>
      </div>

      <footer className="border-t border-[#1a1a1a] px-4 py-4 text-center text-[12px] leading-6 text-[#a8a8a8]">
        <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {['MXInsta', 'About', 'Help', 'API', 'Privacy', 'Terms', 'Locations', 'Popular', 'Jobs', 'Language', 'Contact'].map((item) => (
            <a key={item} href="#" className="hover:underline">
              {item}
            </a>
          ))}
        </nav>
        <p className="mt-1">© 2026 MXInsta</p>
      </footer>

      <Dialog open={showForgotDialog} onOpenChange={(open) => !open && closeForgotDialog()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset your password</DialogTitle>
            <DialogDescription>
              {resetToken
                ? 'Choose a new password for your account.'
                : "Enter the email address for your account and we'll send you a link to reset your password."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            {resetToken ? (
              <>
                <Input
                  type="password"
                  placeholder="New password (min 6 characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-premium text-sm"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={closeForgotDialog}
                    className="text-sm"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={!newPassword || isCompletingReset}
                    onClick={handleCompleteReset}
                    className="bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    {isCompletingReset ? 'Updating...' : 'Update password'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Input
                  type="email"
                  placeholder="Email address"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="input-premium text-sm"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={closeForgotDialog}
                    className="text-sm"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={!forgotEmail.trim() || isSendingReset}
                    onClick={handleSendReset}
                    className="bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    {isSendingReset ? 'Sending...' : 'Send reset link'}
                  </Button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Auth;
