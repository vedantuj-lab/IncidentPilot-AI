import { Router } from 'express';
import { SAMPLE_USERS } from '../data/sampleSeed.ts';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from '../security/auth.ts';
import { checkRateLimit } from '../security/permissions.ts';
import { store } from '../store/persistence.ts';
import type { UserRole } from '../../src/types/incidentpilot.ts';

export const authRouter = Router();

const VALID_ROLES: UserRole[] = [
  'administrator',
  'engineering_manager',
  'engineer',
];

function formatRoleTitle(role: UserRole): string {
  switch (role) {
    case 'administrator':
      return 'Admin Portal';
    case 'engineering_manager':
      return 'Engineering Manager Portal';
    case 'engineer':
      return 'Engineer Portal';
  }
}

authRouter.post('/register', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`register:${ip}`, 15, 60_000)) {
    return res.status(429).json({ error: 'Too many registration attempts. Please try again shortly.' });
  }

  const { name, email, password, portalRole } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  if (store.getUserByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  // Prevent self-assigned privilege escalation: new signups always start as engineer
  if (portalRole && portalRole !== 'engineer') {
    return res.status(403).json({
      error: `Self-registration only creates engineer accounts. Select the Engineer Portal or ask an Administrator to provision a ${portalRole} account.`,
      code: 'PORTAL_ROLE_MISMATCH',
    });
  }

  const passwordHash = hashPassword(password);
  const user = store.createLocalUser({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash,
    role: 'engineer',
  });

  const token = signSessionToken(user.userId, user.role);
  store.appendAuditLog({
    userId: user.userId,
    userName: user.name,
    userRole: user.role,
    action: 'auth.register',
    resourceType: 'user',
    resourceId: user.userId,
    details: 'Registered new account with role engineer',
  });

  return res.status(201).json({
    token,
    user,
    permissions: store.getEffectivePermissionsForUser(user),
  });
});

authRouter.post('/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`login:${ip}`, 25, 60_000)) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
  }

  const { email, password, portalRole } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const record = store.getUserRecordByEmail(normalizedEmail);

  if (!record) {
    store.appendSecurityEvent({
      severity: 'medium',
      category: 'auth_failure',
      actorEmail: normalizedEmail,
      sourceIp: ip,
      outcome: 'blocked',
      summary: `Failed login attempt for unknown email ${normalizedEmail}`,
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (record.active === false) {
    return res.status(403).json({ error: 'This account has been deactivated by an Administrator.' });
  }

  // Demo accounts authenticate either via configured DEMO_ACCOUNT_PASSWORD env var or explicit Demo Sign-In button;
  // local credential accounts verify their scrypt password hash.
  let passwordValid = false;
  if (record.passwordHash) {
    passwordValid = verifyPassword(password, record.passwordHash);
  } else if (record.isSampleUser) {
    const demoPass = process.env.DEMO_ACCOUNT_PASSWORD || 'Demo@1234';
    passwordValid = password === demoPass;
  }

  if (!passwordValid) {
    store.appendSecurityEvent({
      severity: 'medium',
      category: 'auth_failure',
      actorEmail: normalizedEmail,
      sourceIp: ip,
      outcome: 'blocked',
      summary: record.isSampleUser
        ? `Invalid password attempt on sample account ${normalizedEmail} (use the Demo Account Sign-In button unless DEMO_ACCOUNT_PASSWORD is set)`
        : `Invalid password for ${normalizedEmail}`,
    });
    return res.status(401).json({
      error: record.isSampleUser
        ? 'Invalid credentials. For sample demo accounts, use the clearly labeled "Sign In with Demo Account" button on this portal.'
        : 'Invalid email or password.',
    });
  }

  if (portalRole !== undefined && !VALID_ROLES.includes(portalRole)) {
    return res.status(403).json({
      error: `Unsupported portal role "${String(portalRole)}". Select Admin, Engineering Manager, or Engineer.`,
      code: 'PORTAL_ROLE_MISMATCH',
    });
  }

  if (portalRole && record.role !== portalRole) {
    store.appendSecurityEvent({
      severity: 'medium',
      category: 'portal_mismatch',
      actorEmail: record.email,
      sourceIp: ip,
      outcome: 'blocked',
      summary: `Account role (${record.role}) denied access to ${formatRoleTitle(portalRole)}`,
    });
    return res.status(403).json({
      error: `Access denied: ${record.email} holds role "${record.role}" and is not permitted to sign in through the ${formatRoleTitle(portalRole)}.`,
      code: 'PORTAL_ROLE_MISMATCH',
      assignedRole: record.role,
    });
  }

  store.touchUserLogin(record.userId);
  const user = store.getUserById(record.userId) || store.sanitizeUser(record);
  const token = signSessionToken(user.userId, user.role);

  store.appendAuditLog({
    userId: user.userId,
    userName: user.name,
    userRole: user.role,
    action: 'auth.login',
    resourceType: 'user',
    resourceId: user.userId,
    details: `Signed in via ${portalRole ? formatRoleTitle(portalRole) : 'credentials'}`,
  });

  return res.json({
    token,
    user,
    permissions: store.getEffectivePermissionsForUser(user),
  });
});

authRouter.post('/sample-role-session', (req, res) => {
  const { userId, email, portalRole } = req.body ?? {};
  const sampleUser = SAMPLE_USERS.find(
    (u) =>
      (userId && u.userId === userId) ||
      (email && u.email.toLowerCase() === String(email).trim().toLowerCase())
  );
  if (!sampleUser) {
    return res.status(400).json({ error: 'Invalid sample role selection.' });
  }

  const user = store.getUserById(sampleUser.userId) || sampleUser;
  if (user.active === false) {
    return res.status(403).json({ error: 'Sample user account is deactivated.' });
  }

  if (portalRole !== undefined && !VALID_ROLES.includes(portalRole)) {
    return res.status(403).json({
      error: `Unsupported portal role "${String(portalRole)}". Select Admin, Engineering Manager, or Engineer.`,
      code: 'PORTAL_ROLE_MISMATCH',
    });
  }

  if (portalRole && user.role !== portalRole) {
    store.appendSecurityEvent({
      severity: 'medium',
      category: 'portal_mismatch',
      actorEmail: user.email,
      sourceIp: req.ip || 'unknown',
      outcome: 'blocked',
      summary: `Blocked mismatched demo session for ${user.role} inside ${formatRoleTitle(portalRole)}`,
    });
    return res.status(403).json({
      error: `Account ${user.email} is assigned role "${user.role}" and cannot open the ${formatRoleTitle(portalRole)}.`,
      code: 'PORTAL_ROLE_MISMATCH',
      assignedRole: user.role,
    });
  }

  store.touchUserLogin(user.userId);
  const freshUser = store.getUserById(user.userId) || user;
  const token = signSessionToken(freshUser.userId, freshUser.role);

  store.appendAuditLog({
    userId: freshUser.userId,
    userName: freshUser.name,
    userRole: freshUser.role,
    action: 'auth.sample_session',
    resourceType: 'user',
    resourceId: freshUser.userId,
    details: `Started Demo Workspace session as ${freshUser.role} (${freshUser.email})`,
  });

  return res.json({
    token,
    user: freshUser,
    permissions: store.getEffectivePermissionsForUser(freshUser),
    isSampleSession: true,
  });
});

authRouter.post('/portal-verify', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { portalRole } = req.body ?? {};
  if (portalRole !== undefined && !VALID_ROLES.includes(portalRole)) {
    return res.status(403).json({
      error: `Unsupported portal role "${String(portalRole)}".`,
      code: 'PORTAL_ROLE_MISMATCH',
    });
  }
  if (portalRole && user.role !== portalRole) {
    store.appendSecurityEvent({
      severity: 'medium',
      category: 'portal_mismatch',
      actorEmail: user.email,
      sourceIp: req.ip || 'unknown',
      outcome: 'blocked',
      summary: `Google/Firebase identity ${user.email} (${user.role}) denied entry to ${formatRoleTitle(portalRole)}`,
    });
    return res.status(403).json({
      error: `Your verified Google account (${user.email}) has role "${user.role}" and is not authorized for the ${formatRoleTitle(portalRole)}.`,
      code: 'PORTAL_ROLE_MISMATCH',
      assignedRole: user.role,
    });
  }
  return res.json({
    user,
    permissions: store.getEffectivePermissionsForUser(user),
  });
});

authRouter.post('/password-reset/request', (req, res) => {
  const { email } = req.body ?? {};
  if (typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email is required.' });
  }
  const resetToken = store.createPasswordResetToken(email.trim());
  return res.json({
    message:
      'If a registered non-sample account matches that email, a reset token has been generated.',
    previewResetToken: process.env.SMTP_HOST ? undefined : resetToken ?? undefined,
    emailDeliveryConfigured: Boolean(process.env.SMTP_HOST),
  });
});

authRouter.post('/password-reset/confirm', (req, res) => {
  const { email, token, newPassword } = req.body ?? {};
  if (typeof email !== 'string' || typeof token !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Email, reset token, and new password are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const ok = store.consumePasswordResetToken(email.trim(), token.trim(), hashPassword(newPassword));
  if (!ok) {
    return res.status(400).json({ error: 'Invalid or expired password reset token.' });
  }
  return res.json({ message: 'Password updated successfully. You may now log in.' });
});

authRouter.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    store.revokeToken(authHeader.slice('Bearer '.length).trim());
  }
  if (req.user) {
    store.appendAuditLog({
      userId: req.user.userId,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'auth.logout',
      resourceType: 'user',
      resourceId: req.user.userId,
      details: 'Logged out session cleanly',
    });
  }
  return res.json({ message: 'Logged out.' });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  return res.json({
    user,
    permissions: store.getEffectivePermissionsForUser(user),
    sampleUsers: SAMPLE_USERS.map((u) => ({
      userId: u.userId,
      name: u.name,
      email: u.email,
      role: u.role,
      title: u.title,
    })),
  });
});

authRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, title, preferences } = req.body ?? {};
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100)) {
    return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
  }
  if (title !== undefined && (typeof title !== 'string' || title.length > 120)) {
    return res.status(400).json({ error: 'Title must be <= 120 characters.' });
  }
  const updated = store.updateUserProfile(req.user!.userId, {
    name: name?.trim(),
    title: title?.trim(),
    ...(preferences && typeof preferences === 'object' ? { preferences } : {}),
  });
  if (!updated) {
    return res.status(404).json({ error: 'User not found.' });
  }
  return res.json({ user: updated });
});
