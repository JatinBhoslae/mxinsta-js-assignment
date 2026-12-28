import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, type User, type Session } from '@/integrations/api/client';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, username: string, displayName: string) => Promise<{ error: Error | null }>;
  signIn: (emailOrUsername: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = 'mxinsta_token';
const USER_KEY = 'mxinsta_user';

const readCachedUser = (): User | null => {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const readCachedSession = (): Session | null => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  return {
    access_token: token,
    refresh_token: '',
    expires_in: 604800,
    token_type: 'bearer',
    user: readCachedUser(),
  };
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cached = typeof window !== 'undefined' ? readCachedSession() : null;
  const [user, setUser] = useState<User | null>(cached?.user ?? null);
  const [session, setSession] = useState<Session | null>(cached);
  const [loading, setLoading] = useState(!cached?.user);

  useEffect(() => {
    let cancelled = false;

    const applySession = (next: Session | null) => {
      if (cancelled) return;
      const token = localStorage.getItem(TOKEN_KEY);
      // Never drop an in-memory session while a token is still stored.
      // Transient /auth/session failures used to look like a logout.
      if (!next && token) {
        const fallback = readCachedSession();
        setSession(fallback);
        setUser(fallback?.user ?? readCachedUser());
        return;
      }
      setSession(next);
      setUser(next?.user ?? (token ? readCachedUser() : null));
    };

    const checkSuspension = async (uid: string) => {
      try {
        const { data } = await api.from('profiles').select('is_suspended').eq('user_id', uid).maybeSingle();
        if (cancelled) return;
        if (data?.is_suspended) {
          await api.auth.signOut();
          setUser(null);
          setSession(null);
          if (typeof window !== 'undefined') window.alert('This account has been suspended.');
        }
      } catch {
        // Profile lookup failures must not sign the user out.
      }
    };

    const { data: { subscription } } = api.auth.onAuthStateChange(
      (event, nextSession) => {
        applySession(nextSession);
        if (nextSession?.user && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
          setTimeout(() => checkSuspension(nextSession.user.id), 0);
        }
      }
    );

    api.auth.getSession().then(({ data: { session: next } }) => {
      applySession(next);
      if (!cancelled) setLoading(false);
      const uid = next?.user?.id ?? readCachedUser()?.id;
      if (uid) setTimeout(() => checkSuspension(uid), 0);
    }).catch(() => {
      applySession(readCachedSession());
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const signUp = async (email: string, password: string, username: string, displayName: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { error } = await api.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          username,
          display_name: displayName,
        }
      }
    });
    return { error };
  };

  const signIn = async (emailOrUsername: string, password: string) => {
    // The auth backend (POST /auth/signin) resolves either an email or a
    // username (`WHERE u.email = $1 OR p.username = $2`), so we can pass
    // the raw identifier straight through. If it lacks '@', normalize it
    // to lowercase so usernames match case-insensitively.
    const identifier = emailOrUsername.includes('@')
      ? emailOrUsername
      : emailOrUsername.trim().toLowerCase();

    const { error } = await api.auth.signInWithPassword({
      email: identifier,
      password,
    });
    return { error };
  };

  const signOut = async () => {
    await api.auth.signOut();
    setUser(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
