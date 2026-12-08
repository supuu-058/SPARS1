import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const GEMINI_KEY_FOR_SECRET =
  (typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_GEMINI_API_KEY
    : undefined) ||
  process.env.GEMINI_API_KEY ||
  'meridian-local-secret';

const FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(
    `${firebaseConfig.projectId}:${firebaseConfig.appId}:${GEMINI_KEY_FOR_SECRET}`
  )
  .digest('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : FALLBACK_SECRET;
}

class AuthTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthTokenError';
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

interface SessionPayload {
  uid: string;
  email: string;
  exp: number;
}

export function signSessionToken(uid: string, email: string): string {
  const payload: SessionPayload = {
    uid,
    email,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `mt_${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    return parseAndVerifySessionToken(token);
  } catch {
    return null;
  }
}

function parseAndVerifySessionToken(token: string): SessionPayload {
  if (!token.startsWith('mt_')) {
    throw new AuthTokenError('Invalid session token format.');
  }
  const raw = token.slice(3);
  const dotIdx = raw.indexOf('.');
  if (dotIdx === -1) {
    throw new AuthTokenError('Malformed session token.');
  }
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AuthTokenError('Invalid session token signature. Please sign in again.');
  }
  let parsed: SessionPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    throw new AuthTokenError('Corrupted session token payload.');
  }
  if (!parsed.uid || !parsed.email || !parsed.exp) {
    throw new AuthTokenError('Incomplete session token.');
  }
  if (Date.now() > parsed.exp) {
    throw new AuthTokenError('Session expired. Please sign in again.');
  }
  return parsed;
}

export async function getOrCreateFirebaseUser(
  uid: string,
  email: string,
  fullName?: string,
  avatarUrl?: string
) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }

    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({
          uid,
          avatarUrl: avatarUrl || byEmail[0].avatarUrl,
          fullName: byEmail[0].fullName || fullName || email.split('@')[0],
          updatedAt: new Date(),
        })
        .where(eq(users.id, byEmail[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: fullName || email.split('@')[0],
        avatarUrl: avatarUrl || null,
        role: 'pending',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database error in getOrCreateFirebaseUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  dbUser?: DbUser;
  authProvider?: 'firebase' | 'session';
}

async function resolveAuthUser(
  authHeader?: string,
  roleHint?: string,
  nameHint?: string
): Promise<{ user: DbUser; provider: 'firebase' | 'session' } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token === 'null' || token === 'undefined') {
    return null;
  }

  if (token.startsWith('mt_')) {
    const payload = parseAndVerifySessionToken(token);
    const rows = await db.select().from(users).where(eq(users.uid, payload.uid)).limit(1);
    if (rows.length === 0) {
      throw new AuthTokenError('User account for this session no longer exists. Please sign in again.');
    }
    return { user: rows[0], provider: 'session' };
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/id-token-expired') {
      throw new AuthTokenError('Authentication token expired. Please refresh or sign in again.');
    }
    if (code === 'auth/id-token-revoked') {
      throw new AuthTokenError('Authentication session was revoked. Please sign in again.');
    }
    throw new AuthTokenError('Invalid or expired authentication token.');
  }

  const email = decoded.email || `${decoded.uid}@firebase.local`;
  let user = await getOrCreateFirebaseUser(
    decoded.uid,
    email,
    decoded.name || nameHint,
    decoded.picture
  );
  if (
    user.role === 'pending' &&
    (roleHint === 'recruiter' || roleHint === 'candidate')
  ) {
    const [updated] = await db
      .update(users)
      .set({
        role: roleHint,
        fullName: user.fullName || nameHint || email.split('@')[0],
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();
    if (updated) user = updated;
  }
  return { user, provider: 'firebase' };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const roleHint = req.headers['x-spars-role'];
    const nameHint = req.headers['x-spars-name'];
    const resolved = await resolveAuthUser(
      req.headers.authorization,
      typeof roleHint === 'string' ? roleHint : undefined,
      typeof nameHint === 'string' ? nameHint : undefined
    );
    if (!resolved) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    req.dbUser = resolved.user;
    req.authProvider = resolved.provider;
    next();
  } catch (error) {
    if (error instanceof AuthTokenError) {
      return res.status(401).json({ error: error.message });
    }
    console.error('Auth database/server error:', error);
    return res.status(500).json({ error: 'Unable to load user session. Please try again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const roleHint = req.headers['x-spars-role'];
    const nameHint = req.headers['x-spars-name'];
    const resolved = await resolveAuthUser(
      req.headers.authorization,
      typeof roleHint === 'string' ? roleHint : undefined,
      typeof nameHint === 'string' ? nameHint : undefined
    );
    if (resolved) {
      req.dbUser = resolved.user;
      req.authProvider = resolved.provider;
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
};

export const requireRole = (role: 'recruiter' | 'candidate') => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.dbUser.role !== role) {
      return res.status(403).json({
        error: `Access restricted to ${role} accounts.`,
      });
    }
    next();
  };
};
