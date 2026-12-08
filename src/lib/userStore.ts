import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase.ts';
import type {
  AuthUser,
  CandidateProfile,
  Company,
  UserRole,
} from '../types.ts';

const USER_KEY_PREFIX = 'spars_user_';
const COMPANY_KEY_PREFIX = 'spars_company_';
const CANDIDATE_KEY_PREFIX = 'spars_candidate_';
const ACTIVE_USER_KEY = 'spars_active_user_meta';

export function numericIdFromUid(uid: string): number {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) || 1;
}

function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function setActiveUserMeta(
  user: AuthUser | null,
  company?: Company | null
): void {
  try {
    if (!user) {
      localStorage.removeItem(ACTIVE_USER_KEY);
      return;
    }
    localStorage.setItem(
      ACTIVE_USER_KEY,
      JSON.stringify({
        uid: user.uid,
        role: user.role,
        fullName: user.fullName,
        email: user.email,
        companyName: company?.name || '',
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function getActiveUserMeta(): {
  uid: string;
  role: UserRole;
  fullName: string;
  email: string;
  companyName?: string;
} | null {
  return readLocal(ACTIVE_USER_KEY);
}

async function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Firestore timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function saveUserProfile(user: AuthUser): Promise<AuthUser> {
  const payload: AuthUser = {
    ...user,
    id: user.id || numericIdFromUid(user.uid),
    createdAt: user.createdAt || new Date().toISOString(),
  };
  writeLocal(`${USER_KEY_PREFIX}${payload.uid}`, payload);

  try {
    await withTimeout(
      setDoc(
        doc(db, 'users', payload.uid),
        {
          id: payload.id,
          uid: payload.uid,
          email: payload.email,
          role: payload.role,
          fullName: payload.fullName,
          avatarUrl: payload.avatarUrl || null,
          phone: payload.phone || null,
          location: payload.location || null,
          createdAt: payload.createdAt,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
  } catch (err) {
    console.warn('Firestore user profile write fell back to localStorage:', err);
  }

  return payload;
}

export async function saveCompanyProfile(
  uid: string,
  company: Company
): Promise<Company> {
  writeLocal(`${COMPANY_KEY_PREFIX}${uid}`, company);

  try {
    await withTimeout(
      setDoc(
        doc(db, 'companies', uid),
        {
          ...company,
          ownerUid: uid,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
  } catch (err) {
    console.warn('Firestore company profile write fell back to localStorage:', err);
  }

  return company;
}

export async function saveCandidateProfile(
  uid: string,
  profile: CandidateProfile
): Promise<CandidateProfile> {
  writeLocal(`${CANDIDATE_KEY_PREFIX}${uid}`, profile);

  try {
    await withTimeout(
      setDoc(
        doc(db, 'candidates', uid),
        {
          ...profile,
          userUid: uid,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
  } catch (err) {
    console.warn('Firestore candidate profile write fell back to localStorage:', err);
  }

  return profile;
}

export async function loadCompanyProfile(uid: string): Promise<Company | null> {
  const cached = readLocal<Company>(`${COMPANY_KEY_PREFIX}${uid}`);
  try {
    const snap = await withTimeout(getDoc(doc(db, 'companies', uid)));
    if (snap.exists()) {
      const data = snap.data() as Company;
      writeLocal(`${COMPANY_KEY_PREFIX}${uid}`, data);
      return data;
    }
  } catch {
    // Fall back to cached localStorage value
  }
  return cached;
}

export async function loadCandidateProfile(
  uid: string
): Promise<CandidateProfile | null> {
  const cached = readLocal<CandidateProfile>(`${CANDIDATE_KEY_PREFIX}${uid}`);
  try {
    const snap = await withTimeout(getDoc(doc(db, 'candidates', uid)));
    if (snap.exists()) {
      const data = snap.data() as CandidateProfile;
      writeLocal(`${CANDIDATE_KEY_PREFIX}${uid}`, data);
      return data;
    }
  } catch {
    // Fall back to cached localStorage value
  }
  return cached;
}

export async function provisionRoleWorkspace(
  user: AuthUser,
  role: 'recruiter' | 'candidate',
  companyName?: string
): Promise<{
  company: Company | null;
  candidateProfile: CandidateProfile | null;
}> {
  if (role === 'recruiter') {
    const existing = await loadCompanyProfile(user.uid);
    if (existing) {
      if (companyName?.trim() && existing.name !== companyName.trim()) {
        const name = companyName.trim();
        const initials =
          name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() || '')
            .join('') || 'SP';
        const updated = await saveCompanyProfile(user.uid, {
          ...existing,
          name,
          logoInitials: initials,
        });
        return { company: updated, candidateProfile: null };
      }
      return { company: existing, candidateProfile: null };
    }

    const name = companyName?.trim() || `${user.fullName || 'SPARS'} Recruiting`;
    const initials =
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'SP';

    const created = await saveCompanyProfile(user.uid, {
      id: user.id || numericIdFromUid(user.uid),
      ownerUserId: user.id || numericIdFromUid(user.uid),
      name,
      industry: 'Technology & Services',
      size: '50-200 employees',
      website: '',
      headquarters: user.location || 'Bengaluru, Karnataka',
      description: 'Growing organization in India hiring via SPARS.',
      logoInitials: initials,
    });
    return { company: created, candidateProfile: null };
  }

  const existing = await loadCandidateProfile(user.uid);
  if (existing) {
    return { company: null, candidateProfile: existing };
  }

  const created = await saveCandidateProfile(user.uid, {
    id: user.id || numericIdFromUid(user.uid),
    userId: user.id || numericIdFromUid(user.uid),
    fullName: user.fullName || user.email.split('@')[0],
    email: user.email,
    headline: '',
    location: user.location || '',
    yearsExperience: 0,
    highestEducation: '',
    skills: [],
    summary: '',
    linkedinUrl: '',
    portfolioUrl: '',
  });
  return { company: null, candidateProfile: created };
}

export interface FirebaseAuthUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export async function loadUserSessionData(
  fbUser: FirebaseAuthUserLike
): Promise<{
  user: AuthUser;
  company: Company | null;
  candidateProfile: CandidateProfile | null;
}> {
  const email = (fbUser.email || `${fbUser.uid}@firebase.local`).toLowerCase();
  const cachedUser = readLocal<AuthUser>(`${USER_KEY_PREFIX}${fbUser.uid}`);

  let resolvedUser: AuthUser | null = cachedUser;

  try {
    const snap = await withTimeout(getDoc(doc(db, 'users', fbUser.uid)));
    if (snap.exists()) {
      const data = snap.data() as Partial<AuthUser>;
      resolvedUser = {
        id: data.id || cachedUser?.id || numericIdFromUid(fbUser.uid),
        uid: fbUser.uid,
        email: data.email || email,
        role: (data.role as UserRole) || cachedUser?.role || 'pending',
        fullName:
          data.fullName ||
          cachedUser?.fullName ||
          fbUser.displayName ||
          email.split('@')[0],
        avatarUrl: data.avatarUrl ?? fbUser.photoURL ?? null,
        phone: data.phone ?? cachedUser?.phone ?? null,
        location: data.location ?? cachedUser?.location ?? null,
        createdAt: data.createdAt || cachedUser?.createdAt || new Date().toISOString(),
      };
      writeLocal(`${USER_KEY_PREFIX}${fbUser.uid}`, resolvedUser);
    }
  } catch (err) {
    console.warn('Firestore user lookup fell back to localStorage:', err);
  }

  if (!resolvedUser) {
    resolvedUser = await saveUserProfile({
      id: numericIdFromUid(fbUser.uid),
      uid: fbUser.uid,
      email,
      role: 'pending',
      fullName: fbUser.displayName || email.split('@')[0],
      avatarUrl: fbUser.photoURL || null,
      phone: null,
      location: null,
      createdAt: new Date().toISOString(),
    });
  }

  let company: Company | null = null;
  let candidateProfile: CandidateProfile | null = null;

  if (resolvedUser.role === 'recruiter') {
    const workspace = await provisionRoleWorkspace(resolvedUser, 'recruiter');
    company = workspace.company;
  } else if (resolvedUser.role === 'candidate') {
    const workspace = await provisionRoleWorkspace(resolvedUser, 'candidate');
    candidateProfile = workspace.candidateProfile;
  }

  setActiveUserMeta(resolvedUser, company);

  return {
    user: resolvedUser,
    company,
    candidateProfile,
  };
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 8 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. If you originally signed up with Google, please use Continue with Google.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Please check your connection.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before changing your password.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication settings yet.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}
