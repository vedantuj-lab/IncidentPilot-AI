import type { IncidentStatus, Permission, UserRole } from '../../src/types/incidentpilot.ts';

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  administrator: [
    'platform:admin',
    'users:manage',
    'projects:create',
    'projects:manage',
    'services:register',
    'services:manage',
    'incidents:create',
    'incidents:edit',
    'incidents:assign',
    'investigations:start',
    'reproduction:run',
    'remediation:propose',
    'remediation:approve',
    'tests:run',
    'verification:run',
    'integrations:manage',
    'audit:view',
    'reports:export',
    'code:review',
    'infra:simulate',
    'deployments:approve',
  ],
  engineering_manager: [
    'projects:create',
    'projects:manage',
    'services:register',
    'services:manage',
    'incidents:create',
    'incidents:edit',
    'incidents:assign',
    'investigations:start',
    'reproduction:run',
    'remediation:propose',
    'remediation:approve',
    'tests:run',
    'verification:run',
    'audit:view',
    'reports:export',
    'code:review',
    'deployments:approve',
  ],
  engineer: [
    'services:register',
    'services:manage',
    'incidents:create',
    'incidents:edit',
    'investigations:start',
    'reproduction:run',
    'remediation:propose',
    'tests:run',
    'verification:run',
    'integrations:manage',
    'audit:view',
    'reports:export',
    'code:review',
    'infra:simulate',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRolePermissions(role: UserRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

/**
 * Validates incident status transitions to enforce workflow integrity.
 * Crucially, 'resolved_and_verified' can ONLY be entered via recovery verification passing,
 * not manually skipped from 'new' or 'investigating'.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  new: ['investigating', 'evidence_collection', 'inconclusive'],
  investigating: [
    'evidence_collection',
    'root_cause_identified',
    'reproduction_in_progress',
    'remediation_proposed',
    'inconclusive',
  ],
  evidence_collection: [
    'investigating',
    'root_cause_identified',
    'reproduction_in_progress',
    'remediation_proposed',
    'inconclusive',
  ],
  root_cause_identified: [
    'reproduction_in_progress',
    'remediation_proposed',
    'investigating',
    'inconclusive',
  ],
  reproduction_in_progress: [
    'remediation_proposed',
    'root_cause_identified',
    'inconclusive',
  ],
  remediation_proposed: [
    'awaiting_approval',
    'testing',
    'reproduction_in_progress',
    'investigating',
    'inconclusive',
  ],
  awaiting_approval: ['testing', 'remediation_proposed', 'inconclusive'],
  testing: ['recovery_verification', 'remediation_proposed', 'recovery_failed', 'inconclusive'],
  recovery_verification: [
    'resolved_and_verified',
    'partially_recovered',
    'recovery_failed',
    'regression_detected',
    'inconclusive',
  ],
  resolved_and_verified: ['regression_detected', 'investigating'],
  partially_recovered: [
    'investigating',
    'remediation_proposed',
    'testing',
    'recovery_verification',
  ],
  recovery_failed: ['investigating', 'remediation_proposed', 'reproduction_in_progress'],
  regression_detected: ['investigating', 'remediation_proposed', 'reproduction_in_progress'],
  inconclusive: ['investigating', 'evidence_collection', 'reproduction_in_progress'],
};

export function isValidStatusTransition(
  current: IncidentStatus,
  next: IncidentStatus,
  viaVerificationEngine = false
): boolean {
  if (current === next) return true;
  if (next === 'resolved_and_verified' && !viaVerificationEngine) {
    return false;
  }
  return ALLOWED_STATUS_TRANSITIONS[current]?.includes(next) ?? false;
}

/**
 * Validates external integration URLs against SSRF (blocks loopback, link-local, RFC1918 private ranges).
 */
export function validateSafeExternalUrl(rawUrl: string): { valid: boolean; error?: string; parsed?: URL } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, error: 'Invalid URL format' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http:// and https:// URLs are permitted' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host.endsWith('.internal') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { valid: false, error: 'Private, loopback, and metadata addresses are blocked' };
  }
  return { valid: true, parsed };
}

// Sliding-window in-memory rate limiter for auth & execution routes
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

export const ALLOWED_SANDBOX_SCENARIOS = new Set([
  'INC-001',
  'INC-002',
  'INC-003',
  'INC-004',
  'INC-005',
  'INC-006',
  'INC-007',
  'INC-008',
  'INC-009',
  'INC-010',
  'INC-104',
  'health_check',
  'regression_suite',
]);
