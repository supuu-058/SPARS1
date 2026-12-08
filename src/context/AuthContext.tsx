import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { setAuthToken } from '../lib/api.ts';
import {
  formatFirebaseAuthError,
  loadUserSessionData,
  numericIdFromUid,
  provisionRoleWorkspace,
  saveCandidateProfile,
  saveUserProfile,
  setActiveUserMeta,
} from '../lib/userStore.ts';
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
  updateAccountProfile: (params: {
    fullName: string;
    phone?: string;
    location?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<AuthUser>;
  sendPasswordReset: (email: string) => Promise<void>;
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

  const syncFromFirebaseUser = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setAuthToken(null);
      setActiveUserMeta(null);
      setUser(null);
      setCompany(null);
      setCandidateProfile(null);
      setUnreadNotificationsCount(0);
      return;
    }

    const token = await fbUser.getIdToken();
    setAuthToken(token);
    const bundle = await loadUserSessionData(fbUser);
    setUser(bundle.user);
    setCompany(bundle.company);
    setCandidateProfile(bundle.candidateProfile);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      await syncFromFirebaseUser();
    } catch {
      setUser(null);
      setCompany(null);
      setCandidateProfile(null);
      setUnreadNotificationsCount(0);
    }
  }, [syncFromFirebaseUser]);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setAuthToken(token);
          const bundle = await loadUserSessionData(fbUser);
          setUser(bundle.user);
          setCompany(bundle.company);
          setCandidateProfile(bundle.candidateProfile);
        } catch {
          setAuthToken(null);
          setActiveUserMeta(null);
          setUser(null);
          setCompany(null);
          setCandidateProfile(null);
        }
      } else {
        setAuthToken(null);
        setActiveUserMeta(null);
        setUser(null);
        setCompany(null);
        setCandidateProfile(null);
        setUnreadNotificationsCount(0);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const loginWithEmail = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw new Error('Email and password are required.');
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const token = await cred.user.getIdToken();
      setAuthToken(token);
      const bundle = await loadUserSessionData(cred.user);
      setUser(bundle.user);
      setCompany(bundle.company);
      setCandidateProfile(bundle.candidateProfile);
      return bundle.user;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const registerWithEmail = async (params: {
    email: string;
    password: string;
    fullName: string;
    role: 'recruiter' | 'candidate';
    companyName?: string;
  }) => {
    const normalizedEmail = params.email.trim().toLowerCase();
    const displayName = params.fullName.trim() || normalizedEmail.split('@')[0];

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (!params.password || params.password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }
    if (params.role !== 'recruiter' && params.role !== 'candidate') {
      throw new Error('Please choose either "I Want to Hire" or "I Want to Work".');
    }

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        normalizedEmail,
        params.password
      );
      await updateProfile(cred.user, { displayName });
      const token = await cred.user.getIdToken();
      setAuthToken(token);

      const newUser = await saveUserProfile({
        id: numericIdFromUid(cred.user.uid),
        uid: cred.user.uid,
        email: normalizedEmail,
        role: params.role,
        fullName: displayName,
        avatarUrl: cred.user.photoURL || null,
        phone: null,
        location: null,
        createdAt: new Date().toISOString(),
      });

      const workspace = await provisionRoleWorkspace(
        newUser,
        params.role,
        params.companyName
      );

      setActiveUserMeta(newUser, workspace.company);
      setUser(newUser);
      setCompany(workspace.company);
      setCandidateProfile(workspace.candidateProfile);
      return newUser;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const loginWithGoogle = async (
    intendedRole?: 'recruiter' | 'candidate',
    companyName?: string
  ) => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken);

      const existingBundle = await loadUserSessionData(cred.user);
      let resolvedUser = existingBundle.user;
      let resolvedCompany = existingBundle.company;
      let resolvedCandidate = existingBundle.candidateProfile;

      if (
        resolvedUser.role === 'pending' &&
        (intendedRole === 'recruiter' || intendedRole === 'candidate')
      ) {
        resolvedUser = await saveUserProfile({
          ...resolvedUser,
          role: intendedRole,
          fullName: cred.user.displayName || resolvedUser.fullName,
          avatarUrl: cred.user.photoURL || resolvedUser.avatarUrl,
        });
        const workspace = await provisionRoleWorkspace(
          resolvedUser,
          intendedRole,
          companyName
        );
        resolvedCompany = workspace.company;
        resolvedCandidate = workspace.candidateProfile;
      }

      setActiveUserMeta(resolvedUser, resolvedCompany);
      setUser(resolvedUser);
      setCompany(resolvedCompany);
      setCandidateProfile(resolvedCandidate);
      return resolvedUser;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const completePendingRole = async (
    role: 'recruiter' | 'candidate',
    companyName?: string
  ) => {
    const fbUser = auth.currentUser;
    if (!fbUser || !user) {
      throw new Error('Please sign in again to complete your account setup.');
    }

    const updatedUser = await saveUserProfile({
      ...user,
      role,
    });
    const workspace = await provisionRoleWorkspace(updatedUser, role, companyName);

    setActiveUserMeta(updatedUser, workspace.company);
    setUser(updatedUser);
    setCompany(workspace.company);
    setCandidateProfile(workspace.candidateProfile);
    return updatedUser;
  };

  const updateAccountProfile = async (params: {
    fullName: string;
    phone?: string;
    location?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => {
    const fbUser = auth.currentUser;
    if (!fbUser || !user) {
      throw new Error('Authentication required. Please sign in.');
    }

    const cleanName = params.fullName.trim() || user.fullName;
    const cleanPhone = (params.phone || '').trim();
    const cleanLocation = (params.location || '').trim();

    try {
      if (params.newPassword) {
        if (params.newPassword.length < 8) {
          throw new Error('New password must be at least 8 characters.');
        }
        if (params.currentPassword && user.email) {
          const credential = EmailAuthProvider.credential(
            user.email,
            params.currentPassword
          );
          await reauthenticateWithCredential(fbUser, credential);
        }
        await updatePassword(fbUser, params.newPassword);
      }

      if (cleanName !== fbUser.displayName) {
        await updateProfile(fbUser, { displayName: cleanName });
      }
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }

    const updatedUser = await saveUserProfile({
      ...user,
      fullName: cleanName,
      phone: cleanPhone || null,
      location: cleanLocation || null,
    });

    if (updatedUser.role === 'candidate' && candidateProfile) {
      const updatedCandidate = await saveCandidateProfile(updatedUser.uid, {
        ...candidateProfile,
        fullName: cleanName,
        location: cleanLocation,
      });
      setCandidateProfile(updatedCandidate);
    }

    setActiveUserMeta(updatedUser, company);
    setUser(updatedUser);
    return updatedUser;
  };

  const sendPasswordReset = async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new Error('Please provide your account email.');
    }
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const logout = async () => {
    setAuthToken(null);
    setActiveUserMeta(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore sign out errors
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
        updateAccountProfile,
        sendPasswordReset,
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
