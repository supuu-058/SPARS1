import { auth } from './firebase.ts';
import { getActiveUserMeta } from './userStore.ts';
import {
  getLocalResumeDownloadBlob,
  handleStaticFallbackRequest,
} from './staticFallback.ts';

const SESSION_STORAGE_KEY = 'meridian_session_token';
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  try {
    if (token && token.startsWith('mt_')) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function getStoredSessionToken(): string | null {
  try {
    const stored = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return stored && stored.startsWith('mt_') ? stored : null;
  } catch {
    return null;
  }
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function resolveBearerToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && inMemoryToken) {
    if (inMemoryToken.startsWith('mt_') || !auth.currentUser) {
      return inMemoryToken;
    }
  }

  if (auth.currentUser && (!inMemoryToken || !inMemoryToken.startsWith('mt_'))) {
    try {
      const freshToken = await auth.currentUser.getIdToken(forceRefresh);
      inMemoryToken = freshToken;
      return freshToken;
    } catch {
      return inMemoryToken;
    }
  }

  if (!inMemoryToken) {
    const stored = getStoredSessionToken();
    if (stored) {
      inMemoryToken = stored;
      return stored;
    }
  }

  return inMemoryToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const runRequest = async (forceRefresh: boolean) => {
    const headers = new Headers(options.headers || {});
    const token = await resolveBearerToken(forceRefresh);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const meta = getActiveUserMeta();
    if (meta && (meta.role === 'recruiter' || meta.role === 'candidate')) {
      headers.set('X-SPARS-Role', meta.role);
      if (meta.fullName) headers.set('X-SPARS-Name', meta.fullName);
      if (meta.companyName) headers.set('X-SPARS-Company', meta.companyName);
    }
    if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(path, {
      ...options,
      headers,
    });
  };

  let res: Response;
  try {
    res = await runRequest(false);
  } catch {
    if (path.startsWith('/api/')) {
      return handleStaticFallbackRequest<T>(path, options);
    }
    throw new Error('Network request failed.');
  }

  if (res.status === 401) {
    if (auth.currentUser && (!inMemoryToken || !inMemoryToken.startsWith('mt_'))) {
      res = await runRequest(true);
    } else if (inMemoryToken?.startsWith('mt_')) {
      setAuthToken(null);
    }
  }

  const contentType = res.headers.get('content-type') || '';

  // On static hosts (e.g. Firebase Hosting), /api/* returns 404 or SPA HTML fallback
  if (
    path.startsWith('/api/') &&
    (res.status === 404 ||
      (!contentType.includes('application/json') &&
        contentType.includes('text/html')))
  ) {
    return handleStaticFallbackRequest<T>(path, options);
  }

  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

export async function downloadResumeFile(resumeId: number, fileName: string) {
  const fetchDownload = async (forceRefresh: boolean) => {
    const headers = new Headers();
    const token = await resolveBearerToken(forceRefresh);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return fetch(`/api/resumes/${resumeId}/download`, { headers });
  };

  let blob: Blob | null = null;
  try {
    let res = await fetchDownload(false);
    if (res.status === 401 && auth.currentUser && (!inMemoryToken || !inMemoryToken.startsWith('mt_'))) {
      res = await fetchDownload(true);
    }
    const ct = res.headers.get('content-type') || '';
    if (res.ok && !ct.includes('text/html')) {
      blob = await res.blob();
    }
  } catch {
    // Fall back to local resume blob
  }

  if (!blob) {
    blob = getLocalResumeDownloadBlob(resumeId);
  }
  if (!blob) {
    throw new Error('Unable to download resume file.');
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
