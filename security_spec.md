# IncidentPilot AI — Security Specification (Phase 0)

## Data Invariants
1. A user cannot self-assign an elevated role (`administrator`, `engineering_manager`, `devops_engineer`) during profile creation unless verified as the bootstrapped administrator (`vedantuj@gmail.com` with `email_verified == true`).
2. User PII (`email`) is strictly isolated in `/users/{userId}/private/info` and readable only by the owner or an administrator.
3. Project sub-resources (`services`, `dependencies`, `integrations`, `deployments`, `incidents`, `evidence`, `hypotheses`, `reproductions`, `remediations`, `testRuns`, `verifications`) are gated by the Master Gate: the caller must be an active member of `/projects/{projectId}/members/{uid}`, the project owner, or an administrator.
4. Incident terminal status `resolved_and_verified` cannot be arbitrarily set without validation and cannot be bypassed via shadow fields.
5. `auditLogs` are append-only (`allow update, delete: if false;`) and require `userId == request.auth.uid`.
6. Document IDs must satisfy `^[a-zA-Z0-9_-]+$` and length `<= 128` to prevent ID poisoning.
7. Every string field enforces `.size()` bounds and timestamps enforce `request.time`.

## Dirty Dozen Adversarial Payloads
1. **Self-Role Escalation**: Creating `/users/attacker1` with `{ role: "administrator" }` by a non-bootstrapped email -> MUST DENY.
2. **Role Update Escalation**: Updating `/users/dev1` field `role` to `"administrator"` by non-admin -> MUST DENY.
3. **Cross-User PII Read**: Reading `/users/victim1/private/info` by another non-admin user -> MUST DENY.
4. **Shadow Field Injection**: Creating `/projects/proj1` with extra ghost field `{ isVerified: true }` -> MUST DENY.
5. **Identity Spoofing**: Creating `/projects/proj1` with `ownerId: "victim1"` -> MUST DENY.
6. **Orphaned Incident Creation**: Creating `/projects/nonexistent/incidents/inc1` -> MUST DENY.
7. **Unauthorized Project Access**: Reading `/projects/proj1/incidents/inc1` when caller is not in `/projects/proj1/members/{uid}` -> MUST DENY.
8. **ID Poisoning**: Creating `/projects/` + 500-char string or `../evil` -> MUST DENY.
9. **Type Poisoning**: Updating `incident.severity` to boolean `true` or 50KB string -> MUST DENY.
10. **Immutable Field Tampering**: Updating `project.createdAt` or `project.ownerId` -> MUST DENY.
11. **Audit Log Tampering**: Updating or deleting `/auditLogs/log1` -> MUST DENY.
12. **Unverified Email Spoofing**: Request claiming admin email with `email_verified: false` -> MUST DENY.
