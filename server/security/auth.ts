import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Permission, UserAccount, UserRole } from '../../src/types/incidentpilot.ts';
import { store } from '../store/persistence.ts';

function readFirebaseConfig(): { projectId?: string } {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    }
  } catch {
    // Fallback if config is absent
  }
  return {};
}

const firebaseConfig = readFirebaseConfig();

if (!getApps().length && firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id') {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const adminAuth = getApps().length ? getAuth() : null;

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface AuthenticatedRequest extends Request {
  user?: UserAccount;
  tokenSource?: 'firebase' | 'session';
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

interface SessionPayload {
  userId: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(userId: string, role: UserRole, ttlMs = 1000 * 60 * 60 * 12): string {
  const payload: SessionPayload = {
    userId,
    role,
    exp: Date.now() + ttlMs,
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `ip_${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('ip_')) return null;
  const raw = token.slice(3);
  const dotIdx = raw.indexOf('.');
  if (dotIdx === -1) return null;
  const data = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();

  if (store.isTokenRevoked(token)) {
    return res.status(401).json({ error: 'Session has been logged out.' });
  }

  // 1. Check IncidentPilot signed session token
  if (token.startsWith('ip_')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }
    const user = store.getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }
    if (user.active === false) {
      return res.status(403).json({ error: 'Account has been deactivated by an administrator.' });
    }
    req.user = user;
    req.tokenSource = 'session';
    return next();
  }

  // 2. Check Firebase ID token
  if (!adminAuth) {
    return res.status(401).json({ error: 'Firebase Auth verifier unavailable.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').toLowerCase();
    const existing = store.getUserById(decoded.uid) || (email ? store.getUserByEmail(email) : undefined);
    const isBootstrappedAdmin = email === 'vedantuj@gmail.com' && Boolean(decoded.email_verified);
    const resolvedRole: UserRole = isBootstrappedAdmin
      ? 'administrator'
      : existing?.role ?? 'engineer';
    const synced = store.upsertGoogleUser({
      userId: decoded.uid,
      name: decoded.name || email.split('@')[0] || 'Engineer',
      email,
      role: resolvedRole,
    });
    if (synced.active === false) {
      return res.status(403).json({ error: 'Account has been deactivated by an administrator.' });
    }
    req.user = synced;
    req.tokenSource = 'firebase';
    return next();
  } catch (err) {
    console.error('Firebase ID token verification failed:', err instanceof Error ? err.message : err);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const effectivePerms = store.getEffectivePermissionsForUser(req.user);
    if (!effectivePerms.includes(permission)) {
      store.appendSecurityEvent({
        severity: 'medium',
        category: 'rbac_denied',
        actorEmail: req.user.email,
        sourceIp: req.ip || 'unknown',
        outcome: 'blocked',
        summary: `Denied ${req.method} ${req.path} (missing ${permission} for role ${req.user.role})`,
      });
      return res.status(403).json({
        error: `Forbidden: Role "${req.user.role}" does not hold permission "${permission}".`,
      });
    }
    return next();
  };
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      store.appendSecurityEvent({
        severity: 'medium',
        category: 'rbac_denied',
        actorEmail: req.user.email,
        sourceIp: req.ip || 'unknown',
        outcome: 'blocked',
        summary: `Denied role ${req.user.role} access to ${req.method} ${req.path}`,
      });
      return res.status(403).json({
        error: `Forbidden: Role "${req.user.role}" is not permitted for this portal operation.`,
      });
    }
    return next();
  };
}
