import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onIdTokenChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  apiFetch,
  getAuthToken,
  getStoredSessionToken,
  setAuthToken,
} from '../lib/api.ts';
import type { AuthUser, CandidateProfile, Company, UserRole } from '../types.ts';

interface AuthContextValue {
  user: AuthUser | null;
  company: Company | null;
  candidateProfile: CandidateProfile | null;
  unreadNotificationsCount: number;
  loading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<AuthUser>;
  registerWithEmail: (params: {
    email: string;
    password: string;
    fullName: string;
    role: 'recruiter' | 'candidate';
    companyName?: string;
  }) => Promise<AuthUser>;
  loginWithGoogle: (
    intendedRole?: 'recruiter' | 'candidate',
    companyName?: string
  ) => Promise<AuthUser>;
  completePendingRole: (
    role: 'recruiter' | 'candidate',
    companyName?: string
  ) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [candidateProfile, setCandidateProfile] =
    useState<CandidateProfile | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: AuthUser;
        company: Company | null;
        candidateProfile: CandidateProfile | null;
        unreadNotificationsCount: number;
      }>('/api/auth/me');
      setUser(data.user);
      setCompany(data.company);
      setCandidateProfile(data.candidateProfile);
      setUnreadNotificationsCount(data.unreadNotificationsCount || 0);
    } catch {
      setUser(null);
      setCompany(null);
      setCandidateProfile(null);
      setUnreadNotificationsCount(0);
    }
  }, []);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setAuthToken(token);
          await refreshSession();
        } catch {
          setAuthToken(null);
          setUser(null);
        }
      } else {
        const activeToken = getAuthToken();
        const storedSession = getStoredSessionToken();
        const sessionToken =
          activeToken && activeToken.startsWith('mt_')
            ? activeToken
            : storedSession;
        if (sessionToken) {
          setAuthToken(sessionToken);
          await refreshSession();
        } else {
          setAuthToken(null);
          setUser(null);
          setCompany(null);
          setCandidateProfile(null);
          setUnreadNotificationsCount(0);
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshSession]);

  const loginWithEmail = async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    );
    setAuthToken(res.token);
    await refreshSession();
    return res.user;
  };

  const registerWithEmail = async (params: {
    email: string;
    password: string;
    fullName: string;
    role: 'recruiter' | 'candidate';
    companyName?: string;
  }) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
    setAuthToken(res.token);
    await refreshSession();
    return res.user;
  };

  const loginWithGoogle = async (
    intendedRole?: 'recruiter' | 'candidate',
    companyName?: string
  ) => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    setAuthToken(idToken);
    const syncRes = await apiFetch<{ user: AuthUser }>('/api/auth/google-sync', {
      method: 'POST',
      body: JSON.stringify({
        role: intendedRole,
        fullName: cred.user.displayName || undefined,
        companyName,
      }),
    });
    await refreshSession();
    return syncRes.user;
  };

  const completePendingRole = async (
    role: 'recruiter' | 'candidate',
    companyName?: string
  ) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ role, companyName }),
    });
    await refreshSession();
    return res.user;
  };

  const logout = async () => {
    setAuthToken(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore if signed in via server session
    }
    setUser(null);
    setCompany(null);
    setCandidateProfile(null);
    setUnreadNotificationsCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        candidateProfile,
        unreadNotificationsCount,
        loading,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        completePendingRole,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function getDefaultViewForRole(role: UserRole) {
  if (role === 'recruiter') return 'recruiter-dashboard' as const;
  if (role === 'candidate') return 'candidate-dashboard' as const;
  return 'auth' as const;
}
