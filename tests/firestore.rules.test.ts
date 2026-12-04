import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('Firestore Security Rules & Blueprint Invariants', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };

  it('enforces global default-deny safety net and strict ID validation', () => {
    expect(rules).toContain('match /{document=**}');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain("function isValidId(id)");
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
  });

  it('protects against self-role escalation, unverified admin spoofing, and PII leakage', () => {
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain("incoming().role == 'engineer' || (isBootstrappedAdmin() && incoming().role == 'administrator')");
    expect(rules).toContain('match /private/{docId}');
    expect(rules).toContain("docId == 'info'");
  });

  it('enforces Master Gate membership checks, immutable audit logs, and blueprint alignment', () => {
    expect(rules).toContain('function isProjectMember(projectId)');
    expect(rules).toContain('match /auditLogs/{auditId}');
    expect(rules).toContain('allow update, delete: if false;');
    expect(rules).toContain("existing().status != 'resolved_and_verified' || isAdmin()");
    expect(Object.keys(blueprint.entities).length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(blueprint.firestore).length).toBeGreaterThanOrEqual(8);
  });
});
