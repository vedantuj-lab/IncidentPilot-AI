import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validateSafeExternalUrl } from '../server/security/permissions.ts';

const testStorePath = path.join(os.tmpdir(), `incidentpilot-test-${Date.now()}.json`);
process.env.INCIDENTPILOT_STORE_PATH = testStorePath;
delete process.env.GEMINI_API_KEY;

let server: Server;
let baseUrl = '';

async function api<T = Record<string, unknown>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T; text: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data: data as T, text };
}

beforeAll(async () => {
  const { createApp } = await import('../server.ts');
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    if (!server) return resolve();
    server.close((err) => (err ? reject(err) : resolve()));
  });
  try {
    if (fs.existsSync(testStorePath)) fs.unlinkSync(testStorePath);
    if (fs.existsSync(`${testStorePath}.tmp`)) fs.unlinkSync(`${testStorePath}.tmp`);
  } catch {
    // Ignore cleanup errors
  }
});

describe('IncidentPilot AI End-to-End API, RBAC, Workflow & Security Suite', () => {
  let devToken = '';
  let managerToken = '';
  let adminToken = '';
  let createdProjectId = '';
  let createdServiceId = '';
  let createdIncidentId = '';
  let createdRemediationId = '';

  it('exposes honest health status without faking live Gemini credentials', async () => {
    const res = await api<{ status: string; ai: { isConfigured: boolean } }>('/api/health');
    expect(res.status).toBe(200);
    expect(res.data.status).toBe('ok');
    expect(res.data.ai.isConfigured).toBe(false);
  });

  it('rejects unauthenticated requests to protected routes with 401', async () => {
    const res = await api('/api/projects');
    expect(res.status).toBe(401);
  });

  it('registers a new user, enforces non-escalated engineer role, logs in, resets password, and revokes token on logout', async () => {
    const email = `testeng-${Date.now()}@example.com`;
    const reg = await api<{ token: string; user: { role: string; passwordHash?: string } }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: {
          name: 'Test Engineer',
          email,
          password: 'SecurePassword123!',
          role: 'administrator', // Attempt privilege escalation must be ignored
        },
      }
    );
    expect(reg.status).toBe(201);
    expect(reg.data.user.role).toBe('engineer');
    expect(reg.data.user.passwordHash).toBeUndefined();
    expect(reg.data.token.startsWith('ip_')).toBe(true);

    const badLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'WrongPassword!' },
    });
    expect(badLogin.status).toBe(401);

    const resetReq = await api<{ previewResetToken?: string }>('/api/auth/password-reset/request', {
      method: 'POST',
      body: { email },
    });
    expect(resetReq.status).toBe(200);
    expect(resetReq.data.previewResetToken).toBeTruthy();

    const resetConfirm = await api('/api/auth/password-reset/confirm', {
      method: 'POST',
      body: {
        email,
        token: resetReq.data.previewResetToken,
        newPassword: 'UpdatedPassword456!',
      },
    });
    expect(resetConfirm.status).toBe(200);

    const goodLogin = await api<{ token: string; user: { email: string } }>('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'UpdatedPassword456!' },
    });
    expect(goodLogin.status).toBe(200);
    devToken = goodLogin.data.token;

    // Revoke original registration token via logout
    const logout = await api('/api/auth/logout', { method: 'POST', token: reg.data.token });
    expect(logout.status).toBe(200);

    const afterLogout = await api('/api/auth/me', { token: reg.data.token });
    expect(afterLogout.status).toBe(401);
  });

  it('creates sample role sessions for engineering_manager and administrator and enforces RBAC boundaries', async () => {
    const mgrRes = await api<{ token: string; user: { role: string } }>(
      '/api/auth/sample-role-session',
      { method: 'POST', body: { userId: 'user-sample-manager' } }
    );
    expect(mgrRes.status).toBe(200);
    expect(mgrRes.data.user.role).toBe('engineering_manager');
    managerToken = mgrRes.data.token;

    const admRes = await api<{ token: string; user: { role: string } }>(
      '/api/auth/sample-role-session',
      { method: 'POST', body: { userId: 'user-sample-admin' } }
    );
    expect(admRes.status).toBe(200);
    expect(admRes.data.user.role).toBe('administrator');
    adminToken = admRes.data.token;

    // Demo email + Demo@1234 password login works on matching portals and enforces portal isolation
    const demoCases: Array<{ email: string; role: string }> = [
      { email: 'admin@incidentpilot.demo', role: 'administrator' },
      { email: 'manager@incidentpilot.demo', role: 'engineering_manager' },
      { email: 'engineer@incidentpilot.demo', role: 'engineer' },
    ];
    for (const c of demoCases) {
      const okDemo = await api<{ token: string; user: { email: string; role: string } }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { email: c.email, password: 'Demo@1234', portalRole: c.role },
        }
      );
      expect(okDemo.status).toBe(200);
      expect(okDemo.data.user.email).toBe(c.email);
      expect(okDemo.data.user.role).toBe(c.role);
    }

    const wrongDemoPass = await api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'admin@incidentpilot.demo',
        password: 'WrongPassword123',
        portalRole: 'administrator',
      },
    });
    expect(wrongDemoPass.status).toBe(401);

    const mismatchDemoCreds = await api<{ code: string; assignedRole: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: {
          email: 'engineer@incidentpilot.demo',
          password: 'Demo@1234',
          portalRole: 'administrator',
        },
      }
    );
    expect(mismatchDemoCreds.status).toBe(403);
    expect(mismatchDemoCreds.data.code).toBe('PORTAL_ROLE_MISMATCH');
    expect(mismatchDemoCreds.data.assignedRole).toBe('engineer');

    // Engineer cannot create projects or change safety settings
    const devProj = await api('/api/projects', {
      method: 'POST',
      token: devToken,
      body: { projectName: 'Unauthorized Project' },
    });
    expect(devProj.status).toBe(403);

    const mgrSettings = await api('/api/admin/settings', {
      method: 'PATCH',
      token: managerToken,
      body: { maxExecutionDurationMs: 12000 },
    });
    expect(mgrSettings.status).toBe(403);

    // Administrator can update settings, but allowAutoProductionDeploy stays hard-locked to false
    const admSettings = await api<{
      safetyPolicy: { maxExecutionDurationMs: number; allowAutoProductionDeploy: boolean };
    }>('/api/admin/settings', {
      method: 'PATCH',
      token: adminToken,
      body: { maxExecutionDurationMs: 12000, allowAutoProductionDeploy: true },
    });
    expect(admSettings.status).toBe(200);
    expect(admSettings.data.safetyPolicy.maxExecutionDurationMs).toBe(12000);
    expect(admSettings.data.safetyPolicy.allowAutoProductionDeploy).toBe(false);

    // Admin user list never leaks password hashes
    const usersRes = await api<{ users: Array<{ passwordHash?: string }> }>('/api/admin/users', {
      token: adminToken,
    });
    expect(usersRes.status).toBe(200);
    for (const u of usersRes.data.users) {
      expect(u.passwordHash).toBeUndefined();
    }
  });

  it('creates a project, registers a service, isolates unauthorized users, and enforces incident status transitions', async () => {
    const projRes = await api<{ project: { projectId: string } }>('/api/projects', {
      method: 'POST',
      token: managerToken,
      body: {
        projectName: 'Core Payments Engine',
        description: 'Isolated test project',
        environments: ['production', 'staging'],
      },
    });
    expect(projRes.status).toBe(201);
    createdProjectId = projRes.data.project.projectId;

    // Non-member developer is denied access to the private project
    const denied = await api(`/api/projects/${createdProjectId}`, { token: devToken });
    expect(denied.status).toBe(403);

    const svcRes = await api<{ service: { serviceId: string } }>(
      `/api/projects/${createdProjectId}/services`,
      {
        method: 'POST',
        token: managerToken,
        body: {
          serviceName: 'Ledger API',
          serviceType: 'backend_api',
          environment: 'staging',
          repositoryRef: 'org/ledger-api',
        },
      }
    );
    expect(svcRes.status).toBe(201);
    createdServiceId = svcRes.data.service.serviceId;

    const incRes = await api<{ incident: { incidentId: string; status: string } }>('/api/incidents', {
      method: 'POST',
      token: managerToken,
      body: {
        projectId: createdProjectId,
        serviceId: createdServiceId,
        title: 'Ledger settlement timeout spike',
        description: '504 timeouts observed on settlement POST requests.',
        severity: 'high',
        environment: 'staging',
      },
    });
    expect(incRes.status).toBe(201);
    expect(incRes.data.incident.status).toBe('new');
    createdIncidentId = incRes.data.incident.incidentId;

    // Manual jump to resolved_and_verified without passing verification must fail with 400
    const skipStatus = await api(`/api/incidents/${createdIncidentId}`, {
      method: 'PATCH',
      token: managerToken,
      body: { status: 'resolved_and_verified' },
    });
    expect(skipStatus.status).toBe(400);
  });

  it('returns explicit AI_NOT_CONFIGURED (503) for Live AI without GEMINI_API_KEY and supports honest Simulation + Inconclusive handling', async () => {
    const liveRes = await api<{ code: string }>('/api/incidents/INC-002/investigation/start', {
      method: 'POST',
      token: devToken,
    });
    expect(liveRes.status).toBe(503);
    expect(liveRes.data.code).toBe('AI_NOT_CONFIGURED');

    // Simulation on INC-002 identifies probable cause with ranked hypotheses
    const simRes = await api<{
      run: { overallResult: string };
      hypotheses: Array<{ hypothesisId: string; confidenceLevel: string }>;
    }>('/api/incidents/INC-002/investigation/simulate', {
      method: 'POST',
      token: devToken,
    });
    expect(simRes.status).toBe(200);
    expect(simRes.data.run.overallResult).toBe('probable_root_cause_identified');
    expect(simRes.data.hypotheses.length).toBeGreaterThan(0);

    // Simulation on INC-006 (insufficient telemetry) must return inconclusive and block patching
    const inc6Res = await api<{
      incident: { status: string };
      run: { overallResult: string };
      hypotheses: Array<{ hypothesisId: string; confidenceLevel: string }>;
    }>('/api/incidents/INC-006/investigation/simulate', {
      method: 'POST',
      token: devToken,
    });
    expect(inc6Res.status).toBe(200);
    expect(inc6Res.data.run.overallResult).toBe('inconclusive_insufficient_evidence');
    expect(inc6Res.data.incident.status).toBe('inconclusive');

    const blockedPatch = await api('/api/incidents/INC-006/remediation', {
      method: 'POST',
      token: devToken,
      body: { hypothesisId: inc6Res.data.hypotheses[0].hypothesisId, mode: 'sample_simulation' },
    });
    expect(blockedPatch.status).toBe(400);
  });

  it('executes full controlled reproduction -> remediation proposal -> human approval gate -> isolated tests -> independent verification -> export', async () => {
    // 1. Controlled reproduction in isolated Node subprocess
    const repRes = await api<{ run: { resultStatus: string; outputLog: string } }>(
      '/api/incidents/INC-002/reproduction',
      {
        method: 'POST',
        token: devToken,
        body: { scenarioId: 'INC-002' },
      }
    );
    expect(repRes.status).toBe(201);
    expect(repRes.data.run.resultStatus).toBe('failure_reproduced');
    expect(repRes.data.run.outputLog).toContain('Connection acquisition timeouts');

    // 2. Propose remediation (pending approval)
    const remRes = await api<{ proposal: { remediationId: string; approvalStatus: string } }>(
      '/api/incidents/INC-002/remediation',
      {
        method: 'POST',
        token: devToken,
        body: { mode: 'sample_simulation' },
      }
    );
    expect(remRes.status).toBe(201);
    expect(remRes.data.proposal.approvalStatus).toBe('pending');
    createdRemediationId = remRes.data.proposal.remediationId;

    // 3. Running tests BEFORE human approval is blocked
    const unapprovedTest = await api(`/api/remediation/${createdRemediationId}/tests`, {
      method: 'POST',
      token: devToken,
    });
    expect(unapprovedTest.status).toBe(400);

    // 4. Independent verification BEFORE approval must return awaiting_approval
    const earlyVerify = await api<{ verification: { resultStatus: string } }>(
      '/api/incidents/INC-002/verification',
      { method: 'POST', token: managerToken }
    );
    expect(earlyVerify.status).toBe(201);
    expect(earlyVerify.data.verification.resultStatus).toBe('awaiting_approval');

    // 5. Developer cannot self-approve remediation
    const devApprove = await api(`/api/remediation/${createdRemediationId}/approve`, {
      method: 'POST',
      token: devToken,
      body: { comment: 'Trying self-approval' },
    });
    expect(devApprove.status).toBe(403);

    // 6. Engineering Manager approves remediation
    const mgrApprove = await api<{ proposal: { approvalStatus: string } }>(
      `/api/remediation/${createdRemediationId}/approve`,
      {
        method: 'POST',
        token: managerToken,
        body: { comment: 'Verified pool release pattern and approved for sandbox testing.' },
      }
    );
    expect(mgrApprove.status).toBe(200);
    expect(mgrApprove.data.proposal.approvalStatus).toBe('approved');

    // 7. Run controlled tests after approval (executes real isolated subprocesses)
    const testsRes = await api<{ testRuns: Array<{ status: string }> }>(
      `/api/remediation/${createdRemediationId}/tests`,
      { method: 'POST', token: devToken }
    );
    expect(testsRes.status).toBe(201);
    expect(testsRes.data.testRuns.length).toBe(3);
    expect(testsRes.data.testRuns.every((t) => t.status === 'passed')).toBe(true);

    // 8. Run independent recovery verification -> resolved_and_verified
    const verifyRes = await api<{
      verification: { resultStatus: string; afterMetrics: { errorRatePct: number } };
      incident: { status: string };
    }>('/api/incidents/INC-002/verification', {
      method: 'POST',
      token: managerToken,
    });
    expect(verifyRes.status).toBe(201);
    expect(verifyRes.data.verification.resultStatus).toBe('resolved_and_verified');
    expect(verifyRes.data.incident.status).toBe('resolved_and_verified');
    expect(verifyRes.data.verification.afterMetrics.errorRatePct).toBe(0.1);

    // 9. Generate structured report & Markdown export
    const mdRes = await api('/api/incidents/INC-002/report/export?format=markdown', {
      token: devToken,
    });
    expect(mdRes.status).toBe(200);
    expect(mdRes.text).toContain('# Incident Investigation Report: INC-002');
    expect(mdRes.text).toContain('resolved_and_verified');
  });

  it('blocks SSRF internal/loopback/metadata integration endpoints and validates safe URLs', async () => {
    expect(validateSafeExternalUrl('http://127.0.0.1:9090').valid).toBe(false);
    expect(validateSafeExternalUrl('http://localhost:3000').valid).toBe(false);
    expect(validateSafeExternalUrl('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateSafeExternalUrl('http://10.0.1.5:8080').valid).toBe(false);
    expect(validateSafeExternalUrl('file:///etc/passwd').valid).toBe(false);
    expect(validateSafeExternalUrl('https://prometheus.example.com').valid).toBe(true);

    const ssrfRes = await api<{ integration: { connectionStatus: string; lastError?: string } }>(
      '/api/integrations',
      {
        method: 'POST',
        token: adminToken,
        body: {
          integrationId: 'int-prom',
          projectId: 'proj-shopflow',
          endpointOrRepo: 'http://169.254.169.254/latest/meta-data',
        },
      }
    );
    expect(ssrfRes.status).toBe(200);
    expect(ssrfRes.data.integration.connectionStatus).toBe('error');
    expect(ssrfRes.data.integration.lastError).toContain('blocked');
  });

  it('enforces portal-role mismatch blocking and supports 3-portal APIs, INC-104 demo workflow, manual hypotheses, deployments, granular permissions, and SSE stream', async () => {
    // Portal mismatch on demo session -> 403 PORTAL_ROLE_MISMATCH
    const mismatch = await api<{ code: string }>('/api/auth/sample-role-session', {
      method: 'POST',
      body: { userId: 'user-sample-engineer', portalRole: 'administrator' },
    });
    expect(mismatch.status).toBe(403);
    expect(mismatch.data.code).toBe('PORTAL_ROLE_MISMATCH');

    // Legacy 4th portal role is rejected
    const legacyRole = await api<{ code: string }>('/api/auth/sample-role-session', {
      method: 'POST',
      body: { userId: 'user-sample-engineer', portalRole: 'devops_engineer' },
    });
    expect(legacyRole.status).toBe(403);

    // Unified Engineer session
    const engRes = await api<{ token: string; user: { userId: string; role: string } }>(
      '/api/auth/sample-role-session',
      { method: 'POST', body: { userId: 'user-sample-engineer', portalRole: 'engineer' } }
    );
    expect(engRes.status).toBe(200);
    expect(engRes.data.user.role).toBe('engineer');
    const engineerToken = engRes.data.token;

    // Expanded seed workspace counts & flagship INC-104 presence
    const overview = await api<{
      projects: unknown[];
      services: unknown[];
      incidents: Array<{ incidentId: string; priority?: string }>;
      logs: unknown[];
      deployments: unknown[];
    }>('/api/workspace/overview-data', { token: adminToken });
    expect(overview.status).toBe(200);
    expect(overview.data.projects.length).toBeGreaterThanOrEqual(4);
    expect(overview.data.services.length).toBeGreaterThanOrEqual(12);
    expect(overview.data.incidents.length).toBeGreaterThanOrEqual(20);
    expect(overview.data.logs.length).toBeGreaterThanOrEqual(50);
    const inc104 = overview.data.incidents.find((i) => i.incidentId === 'INC-104');
    expect(inc104).toBeTruthy();

    // Flagship INC-104: Sample simulation + manual hypothesis + configurable sandbox reproduction
    const sim104 = await api<{
      run: { overallResult: string };
      hypotheses: Array<{ hypothesisId: string }>;
    }>('/api/incidents/INC-104/investigation/simulate', {
      method: 'POST',
      token: engineerToken,
    });
    expect(sim104.status).toBe(200);
    expect(sim104.data.hypotheses.length).toBeGreaterThan(0);

    const manualHyp = await api<{ hypothesis: { hypothesisId: string; title: string } }>(
      '/api/incidents/INC-104/hypotheses',
      {
        method: 'POST',
        token: engineerToken,
        body: {
          title: 'Payment gateway TLS handshake pool exhaustion',
          explanation: 'Connection keep-alive timeouts pile up during peak checkout retries.',
          confidenceLevel: 'high',
          supportingEvidence: 'log-104-1\nspan-104-pool',
          recommendedNextStep: 'Reproduce with 60 concurrent requests in sandbox',
        },
      }
    );
    expect(manualHyp.status).toBe(201);
    expect(manualHyp.data.hypothesis.title).toContain('Payment gateway');

    const rep104 = await api<{ run: { resultStatus: string; outputLog: string } }>(
      '/api/incidents/INC-104/reproduction',
      {
        method: 'POST',
        token: engineerToken,
        body: { scenarioId: 'INC-104', concurrency: 60, timeoutMs: 2500, payloadSizeKb: 32 },
      }
    );
    expect(rep104.status).toBe(201);
    expect(rep104.data.run.resultStatus).toBe('failure_reproduced');
    expect(rep104.data.run.outputLog).toContain('concurrency=60');

    // Admin governance routes work for admin & return 403 for engineer
    const adminOrgs = await api<{ organizations: unknown[] }>('/api/admin/organizations', {
      token: adminToken,
    });
    expect(adminOrgs.status).toBe(200);
    expect(adminOrgs.data.organizations.length).toBeGreaterThanOrEqual(2);

    const engBlockedOrgs = await api('/api/admin/organizations', { token: engineerToken });
    expect(engBlockedOrgs.status).toBe(403);

    // Admin can grant granular capabilities to an engineer
    const grantRes = await api<{ effectivePermissions: string[] }>(
      '/api/admin/users/user-sample-engineer/permissions',
      {
        method: 'PATCH',
        token: adminToken,
        body: { permissions: ['incidents:create', 'reports:export'] },
      }
    );
    expect(grantRes.status).toBe(200);
    expect(grantRes.data.effectivePermissions).toContain('incidents:create');

    const billing = await api<{ summary: { totalInvestigationsUsed: number } }>(
      '/api/admin/billing-usage',
      { token: adminToken }
    );
    expect(billing.status).toBe(200);
    expect(billing.data.summary.totalInvestigationsUsed).toBeGreaterThan(0);

    // Manager analytics route
    const mgrAnalytics = await api<{
      slaSummary: { withinSla: number };
      teamWorkload: Array<{ role: string }>;
    }>('/api/manager/analytics', { token: managerToken });
    expect(mgrAnalytics.status).toBe(200);
    expect(mgrAnalytics.data.teamWorkload.length).toBeGreaterThan(0);
    expect(mgrAnalytics.data.teamWorkload.every((m) => m.role === 'engineer')).toBe(true);

    // Engineer workspace route
    const engWs = await api<{ errorClusters: unknown[]; assignedIncidents: unknown[] }>(
      '/api/developer/workspace',
      { token: engineerToken }
    );
    expect(engWs.status).toBe(200);
    expect(engWs.data.errorClusters.length).toBeGreaterThan(0);

    // Engineer deployment recording
    const deployRes = await api<{ deployment: { deploymentId: string; version: string; status: string } }>(
      '/api/projects/proj-shopflow/deployments',
      {
        method: 'POST',
        token: engineerToken,
        body: {
          serviceId: 'svc-payment',
          version: 'v2.19.4',
          commitId: 'abc1234',
          commitMessage: 'Increase payment gateway retry backoff',
          changedFiles: ['services/payment/client.ts'],
          environment: 'staging',
          status: 'succeeded',
        },
      }
    );
    expect(deployRes.status).toBe(201);
    expect(deployRes.data.deployment.version).toBe('v2.19.4');
    expect(deployRes.data.deployment.status).toBe('succeeded');

    // Engineer infrastructure & container restart
    const infraRes = await api<{ containers: Array<{ containerId: string; restarts: number }> }>(
      '/api/devops/infrastructure',
      { token: engineerToken }
    );
    expect(infraRes.status).toBe(200);
    expect(infraRes.data.containers.length).toBeGreaterThanOrEqual(10);

    const targetPod = infraRes.data.containers[0];
    const restartRes = await api<{ container: { restarts: number } }>(
      `/api/devops/containers/${targetPod.containerId}/restart`,
      { method: 'POST', token: engineerToken }
    );
    expect(restartRes.status).toBe(200);
    expect(restartRes.data.container.restarts).toBe(targetPod.restarts + 1);

    // Real-time SSE events stream accepts authenticated connection and emits connected payload
    const controller = new AbortController();
    const sseResponse = await fetch(`${baseUrl}/api/events/stream`, {
      headers: { Authorization: `Bearer ${managerToken}` },
      signal: controller.signal,
    });
    expect(sseResponse.status).toBe(200);
    expect(sseResponse.headers.get('content-type')).toContain('text/event-stream');
    const reader = sseResponse.body?.getReader();
    expect(reader).toBeTruthy();
    if (reader) {
      const firstChunk = await reader.read();
      const textChunk = new TextDecoder().decode(firstChunk.value);
      expect(textChunk).toContain('connected');
      controller.abort();
    }
  });
});

