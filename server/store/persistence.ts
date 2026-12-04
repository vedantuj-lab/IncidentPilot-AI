import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AiConfiguration,
  AuditLogEntry,
  ContainerMetric,
  DeploymentRecord,
  Hypothesis,
  Incident,
  IncidentComment,
  IntegrationConfig,
  InvestigationRun,
  InvestigationStep,
  LogRecord,
  MetricSeries,
  NotificationItem,
  Organization,
  Permission,
  Project,
  ProjectInvitation,
  ProjectMember,
  RemediationProposal,
  ReproductionRun,
  SafetyPolicy,
  SecurityEvent,
  Service,
  ServiceDependency,
  TestRun,
  TraceSpan,
  UserAccount,
  UserPreferences,
  UserRole,
  VerificationResult,
} from '../../src/types/incidentpilot.ts';
import {
  buildSampleSeedState,
  SAMPLE_PROJECT_ID,
  SAMPLE_SEED_VERSION,
  SAMPLE_USERS,
} from '../data/sampleSeed.ts';
import { ROLE_PERMISSIONS } from '../security/permissions.ts';

export interface StoredUserRecord extends UserAccount {
  passwordHash?: string;
}

export interface PersistedDatabase {
  seedVersion?: number;
  users: StoredUserRecord[];
  organizations: Organization[];
  projects: Project[];
  members: ProjectMember[];
  invitations: ProjectInvitation[];
  services: Service[];
  dependencies: ServiceDependency[];
  incidents: Incident[];
  logs: LogRecord[];
  metrics: MetricSeries[];
  traces: TraceSpan[];
  deployments: DeploymentRecord[];
  hypotheses: Hypothesis[];
  investigationSteps: InvestigationStep[];
  investigationRuns: InvestigationRun[];
  reproductionRuns: ReproductionRun[];
  remediations: RemediationProposal[];
  testRuns: TestRun[];
  verifications: VerificationResult[];
  comments: IncidentComment[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  integrations: IntegrationConfig[];
  safetyPolicy: SafetyPolicy;
  aiConfiguration: AiConfiguration;
  securityEvents: SecurityEvent[];
  containers: ContainerMetric[];
  rolePermissions: Record<UserRole, Permission[]>;
  passwordResetTokens: Array<{ email: string; token: string; expiresAt: number }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = process.env.INCIDENTPILOT_STORE_PATH
  ? path.resolve(process.env.INCIDENTPILOT_STORE_PATH)
  : path.join(DATA_DIR, 'incidentpilot-store.json');

function normalizeLegacyRole(role: string | undefined): UserRole {
  if (role === 'administrator' || role === 'engineering_manager' || role === 'engineer') {
    return role;
  }
  return 'engineer';
}

function normalizeLegacyUserId(userId: string | undefined): string | undefined {
  if (!userId) return userId;
  if (userId === 'user-sample-dev') return 'user-sample-engineer';
  if (userId === 'user-sample-devops') return 'user-sample-engineer-2';
  return userId;
}

function cloneDefaultPermissions(): Record<UserRole, Permission[]> {
  return {
    administrator: [...ROLE_PERMISSIONS.administrator],
    engineering_manager: [...ROLE_PERMISSIONS.engineering_manager],
    engineer: [...ROLE_PERMISSIONS.engineer],
  };
}

function createInitialDb(): PersistedDatabase {
  const seed = buildSampleSeedState();
  return {
    users: SAMPLE_USERS.map(({ samplePassLabel: _ignored, ...user }) => user),
    ...seed,
    rolePermissions: cloneDefaultPermissions(),
    passwordResetTokens: [],
  };
}

class PersistenceStore {
  private db: PersistedDatabase;
  private revokedTokens = new Set<string>();

  constructor() {
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedDatabase {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as PersistedDatabase;
        if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.incidents)) {
          // Seamless upgrade from older seed versions to v3 (3-portal consolidated schema + INC-104)
          if ((parsed.seedVersion ?? 1) < SAMPLE_SEED_VERSION || !Array.isArray(parsed.organizations)) {
            const freshSeed = buildSampleSeedState();
            const customUsers = (parsed.users || [])
              .filter((u) => !u.isSampleUser)
              .map((u) => ({ ...u, role: normalizeLegacyRole(u.role) }));
            const sampleUsers = SAMPLE_USERS.map(({ samplePassLabel: _ignored, ...u }) => u);
            const customProjects = (parsed.projects || []).filter((p) => !p.isSampleData);
            const customProjectIds = new Set(customProjects.map((p) => p.projectId));

            const upgraded: PersistedDatabase = {
              users: [...sampleUsers, ...customUsers],
              ...freshSeed,
              projects: [...freshSeed.projects, ...customProjects],
              members: [
                ...freshSeed.members,
                ...(parsed.members || [])
                  .filter((m) => customProjectIds.has(m.projectId))
                  .map((m) => ({
                    ...m,
                    userId: normalizeLegacyUserId(m.userId) || m.userId,
                    role: normalizeLegacyRole(m.role),
                  })),
              ],
              invitations: [
                ...freshSeed.invitations,
                ...(parsed.invitations || [])
                  .filter((i) => customProjectIds.has(i.projectId))
                  .map((i) => ({ ...i, role: normalizeLegacyRole(i.role) })),
              ],
              services: [
                ...freshSeed.services,
                ...(parsed.services || []).filter((s) => customProjectIds.has(s.projectId)),
              ],
              dependencies: [
                ...freshSeed.dependencies,
                ...(parsed.dependencies || []).filter((d) => customProjectIds.has(d.projectId)),
              ],
              incidents: [
                ...freshSeed.incidents,
                ...(parsed.incidents || [])
                  .filter((i) => customProjectIds.has(i.projectId))
                  .map((i) => ({ ...i, assignedUserId: normalizeLegacyUserId(i.assignedUserId) })),
              ],
              logs: [...freshSeed.logs, ...(parsed.logs || []).filter((l) => customProjectIds.has(l.projectId))],
              metrics: [...freshSeed.metrics, ...(parsed.metrics || []).filter((m) => customProjectIds.has(m.projectId))],
              traces: [...freshSeed.traces, ...(parsed.traces || []).filter((t) => customProjectIds.has(t.projectId))],
              deployments: [...freshSeed.deployments, ...(parsed.deployments || []).filter((d) => customProjectIds.has(d.projectId))],
              rolePermissions: cloneDefaultPermissions(),
              passwordResetTokens: parsed.passwordResetTokens || [],
            };
            this.persist(upgraded);
            return upgraded;
          }
          if (!parsed.rolePermissions || !(parsed.rolePermissions as Record<string, unknown>).engineer) {
            parsed.rolePermissions = cloneDefaultPermissions();
          }
          return this.ensureCollections(parsed);
        }
      }
    } catch (err) {
      console.error('Failed to read persisted store, reinitializing sample seed:', err);
    }
    const initial = createInitialDb();
    this.persist(initial);
    return this.ensureCollections(initial);
  }

  private ensureCollections(db: PersistedDatabase): PersistedDatabase {
    const fresh = buildSampleSeedState();
    db.users = db.users || SAMPLE_USERS.map(({ samplePassLabel: _ignored, ...u }) => u);
    db.organizations = db.organizations || fresh.organizations;
    db.projects = db.projects || fresh.projects;
    db.members = db.members || fresh.members;
    db.invitations = db.invitations || [];
    db.services = db.services || fresh.services;
    db.dependencies = db.dependencies || [];
    db.incidents = db.incidents || fresh.incidents;
    db.logs = db.logs || fresh.logs;
    db.metrics = db.metrics || fresh.metrics;
    db.traces = db.traces || fresh.traces;
    db.deployments = db.deployments || fresh.deployments;
    db.hypotheses = db.hypotheses || fresh.hypotheses;
    db.investigationSteps = db.investigationSteps || fresh.investigationSteps;
    db.investigationRuns = db.investigationRuns || fresh.investigationRuns;
    db.reproductionRuns = db.reproductionRuns || fresh.reproductionRuns;
    db.remediations = db.remediations || fresh.remediations;
    db.testRuns = db.testRuns || fresh.testRuns;
    db.verifications = db.verifications || fresh.verifications;
    db.comments = db.comments || fresh.comments;
    db.notifications = db.notifications || fresh.notifications;
    db.auditLogs = db.auditLogs || [];
    db.integrations = db.integrations || fresh.integrations;
    db.containers = db.containers || fresh.containers;
    db.securityEvents = db.securityEvents || [];
    db.safetyPolicy = db.safetyPolicy || fresh.safetyPolicy;
    db.aiConfiguration = db.aiConfiguration || fresh.aiConfiguration;
    db.rolePermissions = db.rolePermissions || cloneDefaultPermissions();
    db.passwordResetTokens = db.passwordResetTokens || [];
    return db;
  }

  private persist(target: PersistedDatabase = this.db) {
    try {
      const storeDir = path.dirname(STORE_PATH);
      if (!fs.existsSync(storeDir)) {
        fs.mkdirSync(storeDir, { recursive: true });
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public resetSampleWorkspace(actor: UserAccount): PersistedDatabase {
    const freshSeed = buildSampleSeedState();
    const customUsers = this.db.users.filter((u) => !u.isSampleUser);
    const sampleUsers = SAMPLE_USERS.map(({ samplePassLabel: _ignored, ...u }) => u);
    const customProjects = this.db.projects.filter((p) => !p.isSampleData);
    const customProjectIds = new Set(customProjects.map((p) => p.projectId));

    this.db = {
      users: [...sampleUsers, ...customUsers],
      organizations: freshSeed.organizations,
      projects: [...freshSeed.projects, ...customProjects],
      members: [
        ...freshSeed.members,
        ...this.db.members.filter((m) => customProjectIds.has(m.projectId)),
      ],
      invitations: [
        ...freshSeed.invitations,
        ...this.db.invitations.filter((i) => customProjectIds.has(i.projectId)),
      ],
      services: [
        ...freshSeed.services,
        ...this.db.services.filter((s) => customProjectIds.has(s.projectId)),
      ],
      dependencies: [
        ...freshSeed.dependencies,
        ...this.db.dependencies.filter((d) => customProjectIds.has(d.projectId)),
      ],
      incidents: [
        ...freshSeed.incidents,
        ...this.db.incidents.filter((i) => customProjectIds.has(i.projectId)),
      ],
      logs: [...freshSeed.logs, ...this.db.logs.filter((l) => customProjectIds.has(l.projectId))],
      metrics: [
        ...freshSeed.metrics,
        ...this.db.metrics.filter((m) => customProjectIds.has(m.projectId)),
      ],
      traces: [
        ...freshSeed.traces,
        ...this.db.traces.filter((t) => customProjectIds.has(t.projectId)),
      ],
      deployments: [
        ...freshSeed.deployments,
        ...this.db.deployments.filter((d) => customProjectIds.has(d.projectId)),
      ],
      hypotheses: [
        ...freshSeed.hypotheses,
        ...this.db.hypotheses.filter((h) => customProjectIds.has(h.projectId)),
      ],
      investigationSteps: [
        ...freshSeed.investigationSteps,
        ...this.db.investigationSteps.filter((s) => customProjectIds.has(s.projectId)),
      ],
      investigationRuns: [
        ...freshSeed.investigationRuns,
        ...this.db.investigationRuns.filter((r) => customProjectIds.has(r.projectId)),
      ],
      reproductionRuns: [
        ...freshSeed.reproductionRuns,
        ...this.db.reproductionRuns.filter((r) => customProjectIds.has(r.projectId)),
      ],
      remediations: [
        ...freshSeed.remediations,
        ...this.db.remediations.filter((r) => customProjectIds.has(r.projectId)),
      ],
      testRuns: [
        ...freshSeed.testRuns,
        ...this.db.testRuns.filter((t) => customProjectIds.has(t.projectId)),
      ],
      verifications: [
        ...freshSeed.verifications,
        ...this.db.verifications.filter((v) => customProjectIds.has(v.projectId)),
      ],
      comments: [
        ...freshSeed.comments,
        ...this.db.comments.filter((c) => customProjectIds.has(c.projectId)),
      ],
      notifications: freshSeed.notifications,
      auditLogs: [
        {
          auditId: `aud-${crypto.randomUUID().slice(0, 8)}`,
          userId: actor.userId,
          userName: actor.name,
          userRole: actor.role,
          projectId: SAMPLE_PROJECT_ID,
          action: 'workspace.sample_reset',
          resourceType: 'project',
          resourceId: SAMPLE_PROJECT_ID,
          details: 'Sample workspace reset to initial deterministic baseline',
          timestamp: new Date().toISOString(),
        },
        ...freshSeed.auditLogs,
      ],
      integrations: freshSeed.integrations,
      safetyPolicy: freshSeed.safetyPolicy,
      aiConfiguration: freshSeed.aiConfiguration,
      securityEvents: freshSeed.securityEvents,
      containers: freshSeed.containers,
      rolePermissions: cloneDefaultPermissions(),
      seedVersion: SAMPLE_SEED_VERSION,
      passwordResetTokens: [],
    };
    this.persist();
    return this.db;
  }

  public revokeToken(token: string) {
    this.revokedTokens.add(token);
  }

  public isTokenRevoked(token: string): boolean {
    return this.revokedTokens.has(token);
  }

  public sanitizeUser(user: StoredUserRecord): UserAccount {
    const { passwordHash: _ignored, ...safe } = user;
    return {
      ...safe,
      active: safe.active ?? true,
    };
  }

  public getUsers(): UserAccount[] {
    return this.db.users.map((u) => this.sanitizeUser(u));
  }

  public getUserById(userId: string): UserAccount | undefined {
    const found = this.db.users.find((u) => u.userId === userId);
    return found ? this.sanitizeUser(found) : undefined;
  }

  public getUserRecordByEmail(email: string): StoredUserRecord | undefined {
    return this.db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  }

  public getUserByEmail(email: string): UserAccount | undefined {
    const found = this.getUserRecordByEmail(email);
    return found ? this.sanitizeUser(found) : undefined;
  }

  public createLocalUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
    title?: string;
    organizationId?: string;
  }): UserAccount {
    const now = new Date().toISOString();
    const user: StoredUserRecord = {
      userId: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'engineer',
      title: input.title || 'Engineer',
      active: true,
      lastLoginAt: now,
      organizationId: input.organizationId || 'org-shopflow',
      preferences: {
        emailAlerts: true,
        compactTables: false,
        defaultEnvironment: 'staging',
        digestFrequency: 'realtime',
      },
      authSource: 'local_credentials',
      isSampleUser: false,
      createdAt: now,
      updatedAt: now,
    };
    this.db.users.push(user);
    this.db.members.push({
      userId: user.userId,
      projectId: SAMPLE_PROJECT_ID,
      name: user.name,
      email: user.email,
      role: user.role,
      addedAt: now,
    });
    this.persist();
    return this.sanitizeUser(user);
  }

  public upsertGoogleUser(input: {
    userId: string;
    name: string;
    email: string;
    role: UserRole;
  }): UserAccount {
    const now = new Date().toISOString();
    const existingIdx = this.db.users.findIndex(
      (u) => u.userId === input.userId || u.email.toLowerCase() === input.email.toLowerCase()
    );
    if (existingIdx >= 0) {
      const current = this.db.users[existingIdx];
      this.db.users[existingIdx] = {
        ...current,
        name: input.name || current.name,
        email: input.email || current.email,
        role: input.role === 'administrator' ? 'administrator' : current.role,
        authSource: 'google_firebase',
        lastLoginAt: now,
        updatedAt: now,
      };
      this.persist();
      return this.sanitizeUser(this.db.users[existingIdx]);
    }
    const created: StoredUserRecord = {
      userId: input.userId,
      name: input.name,
      email: input.email.toLowerCase(),
      role: input.role,
      title: input.role === 'administrator' ? 'Platform Administrator' : 'Engineer',
      active: true,
      lastLoginAt: now,
      organizationId: 'org-shopflow',
      preferences: {
        emailAlerts: true,
        compactTables: false,
        defaultEnvironment: 'staging',
        digestFrequency: 'realtime',
      },
      authSource: 'google_firebase',
      isSampleUser: false,
      createdAt: now,
      updatedAt: now,
    };
    this.db.users.push(created);
    this.db.members.push({
      userId: created.userId,
      projectId: SAMPLE_PROJECT_ID,
      name: created.name,
      email: created.email,
      role: created.role,
      addedAt: now,
    });
    this.persist();
    return this.sanitizeUser(created);
  }

  public touchUserLogin(userId: string) {
    const idx = this.db.users.findIndex((u) => u.userId === userId);
    if (idx !== -1) {
      this.db.users[idx].lastLoginAt = new Date().toISOString();
      this.persist();
    }
  }

  public updateUserProfile(
    userId: string,
    patch: { name?: string; title?: string; preferences?: Partial<UserPreferences> }
  ): UserAccount | undefined {
    const idx = this.db.users.findIndex((u) => u.userId === userId);
    if (idx === -1) return undefined;
    const current = this.db.users[idx];
    this.db.users[idx] = {
      ...current,
      ...(patch.name ? { name: patch.name } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.preferences
        ? {
            preferences: {
              emailAlerts: current.preferences?.emailAlerts ?? true,
              compactTables: current.preferences?.compactTables ?? false,
              defaultEnvironment: current.preferences?.defaultEnvironment ?? 'staging',
              digestFrequency: current.preferences?.digestFrequency ?? 'realtime',
              ...patch.preferences,
            },
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.sanitizeUser(this.db.users[idx]);
  }

  public updateUserByAdmin(
    userId: string,
    patch: { name?: string; title?: string; role?: UserRole; active?: boolean; organizationId?: string }
  ): UserAccount | undefined {
    const idx = this.db.users.findIndex((u) => u.userId === userId);
    if (idx === -1) return undefined;
    const current = this.db.users[idx];
    this.db.users[idx] = {
      ...current,
      ...(patch.name ? { name: patch.name } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.role ? { role: patch.role } : {}),
      ...(typeof patch.active === 'boolean' ? { active: patch.active } : {}),
      ...(patch.organizationId ? { organizationId: patch.organizationId } : {}),
      updatedAt: new Date().toISOString(),
    };
    if (patch.role) {
      this.db.members = this.db.members.map((m) =>
        m.userId === userId ? { ...m, role: patch.role! } : m
      );
    }
    this.persist();
    return this.sanitizeUser(this.db.users[idx]);
  }

  public updateUserRole(userId: string, role: UserRole): UserAccount | undefined {
    return this.updateUserByAdmin(userId, { role });
  }

  public updateUserCustomPermissions(userId: string, permissions: Permission[]): UserAccount | undefined {
    const idx = this.db.users.findIndex((u) => u.userId === userId);
    if (idx === -1) return undefined;
    const current = this.db.users[idx];
    const sanitized =
      current.role === 'administrator'
        ? Array.from(new Set<Permission>(permissions))
        : Array.from(new Set<Permission>(permissions.filter((p) => p !== 'platform:admin' && p !== 'users:manage')));
    this.db.users[idx] = {
      ...current,
      customPermissions: sanitized,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.sanitizeUser(this.db.users[idx]);
  }

  public createPasswordResetToken(email: string): string | null {
    const user = this.getUserRecordByEmail(email);
    if (!user || user.isSampleUser) return null;
    const token = crypto.randomBytes(16).toString('hex');
    this.db.passwordResetTokens = this.db.passwordResetTokens.filter(
      (t) => t.email.toLowerCase() !== email.toLowerCase()
    );
    this.db.passwordResetTokens.push({
      email: email.toLowerCase(),
      token,
      expiresAt: Date.now() + 1000 * 60 * 15,
    });
    this.persist();
    return token;
  }

  public consumePasswordResetToken(email: string, token: string, newPasswordHash: string): boolean {
    const idx = this.db.passwordResetTokens.findIndex(
      (t) =>
        t.email.toLowerCase() === email.toLowerCase() &&
        t.token === token &&
        t.expiresAt > Date.now()
    );
    if (idx === -1) return false;
    const userIdx = this.db.users.findIndex((u) => u.email.toLowerCase() === email.toLowerCase());
    if (userIdx === -1) return false;
    this.db.users[userIdx].passwordHash = newPasswordHash;
    this.db.users[userIdx].updatedAt = new Date().toISOString();
    this.db.passwordResetTokens.splice(idx, 1);
    this.persist();
    return true;
  }

  // Role permissions management
  public getRolePermissionsMap(): Record<UserRole, Permission[]> {
    return this.db.rolePermissions || cloneDefaultPermissions();
  }

  public getPermissionsForRole(role: UserRole): Permission[] {
    return this.getRolePermissionsMap()[role] || ROLE_PERMISSIONS[role] || [];
  }

  public getEffectivePermissionsForUser(user: UserAccount): Permission[] {
    const base = this.getPermissionsForRole(user.role);
    const custom = Array.isArray(user.customPermissions) ? user.customPermissions : [];
    const combined = Array.from(new Set<Permission>([...base, ...custom]));
    if (user.role === 'administrator') {
      return combined;
    }
    return combined.filter((p) => p !== 'platform:admin' && p !== 'users:manage');
  }

  public updateRolePermissions(role: UserRole, permissions: Permission[]): Permission[] {
    if (!this.db.rolePermissions) {
      this.db.rolePermissions = cloneDefaultPermissions();
    }
    // Hard security invariant: non-administrators cannot receive platform:admin or users:manage
    const sanitized =
      role === 'administrator'
        ? Array.from(new Set<Permission>([...permissions, 'platform:admin', 'users:manage']))
        : permissions.filter((p) => p !== 'platform:admin' && p !== 'users:manage');
    this.db.rolePermissions[role] = Array.from(new Set(sanitized));
    this.persist();
    return this.db.rolePermissions[role];
  }

  // Organizations
  public getOrganizations(): Organization[] {
    return this.db.organizations || [];
  }

  public createOrganization(input: Omit<Organization, 'organizationId' | 'createdAt'>): Organization {
    const org: Organization = {
      ...input,
      organizationId: `org-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db.organizations.unshift(org);
    this.persist();
    return org;
  }

  public updateOrganization(
    organizationId: string,
    patch: Partial<Pick<Organization, 'name' | 'plan' | 'monthlyQuotaInvestigations' | 'memberIds' | 'workspaceIds'>>
  ): Organization | undefined {
    const idx = this.db.organizations.findIndex((o) => o.organizationId === organizationId);
    if (idx === -1) return undefined;
    this.db.organizations[idx] = { ...this.db.organizations[idx], ...patch };
    this.persist();
    return this.db.organizations[idx];
  }

  public canUserAccessProject(user: UserAccount, projectId: string): boolean {
    if (user.role === 'administrator') return true;
    const lower = (projectId || '').toLowerCase();
    const proj = this.db.projects.find((p) => p.projectId === projectId || p.projectId.toLowerCase() === lower);
    if (!proj) return false;
    if (proj.ownerId === user.userId) return true;
    if (proj.isSampleData || lower === 'proj-shopflow' || lower === 'proj-payments' || lower === 'proj-analytics' || lower === 'proj-core') return true;
    return this.db.members.some((m) => m.projectId === proj.projectId && m.userId === user.userId);
  }

  public getProjectsForUser(user: UserAccount): Project[] {
    if (user.role === 'administrator') return this.db.projects;
    return this.db.projects.filter((p) => this.canUserAccessProject(user, p.projectId));
  }

  public getProjectById(projectId: string): Project | undefined {
    const lower = (projectId || '').toLowerCase();
    return this.db.projects.find((p) => p.projectId === projectId || p.projectId.toLowerCase() === lower);
  }

  public createProject(input: Omit<Project, 'projectId' | 'createdAt' | 'updatedAt'>, owner: UserAccount): Project {
    const now = new Date().toISOString();
    const project: Project = {
      ...input,
      organizationId: input.organizationId || owner.organizationId || 'org-shopflow',
      projectId: `proj-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: now,
      updatedAt: now,
    };
    this.db.projects.unshift(project);
    this.db.members.push({
      userId: owner.userId,
      projectId: project.projectId,
      name: owner.name,
      email: owner.email,
      role: owner.role,
      addedAt: now,
    });
    this.persist();
    return project;
  }

  public updateProject(
    projectId: string,
    patch: Partial<Pick<Project, 'projectName' | 'description' | 'status' | 'environments' | 'organizationId'>>
  ): Project | undefined {
    const idx = this.db.projects.findIndex((p) => p.projectId === projectId);
    if (idx === -1) return undefined;
    this.db.projects[idx] = {
      ...this.db.projects[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.db.projects[idx];
  }

  public deleteProject(projectId: string): boolean {
    const idx = this.db.projects.findIndex((p) => p.projectId === projectId);
    if (idx === -1) return false;
    this.db.projects.splice(idx, 1);
    this.db.members = this.db.members.filter((m) => m.projectId !== projectId);
    this.db.services = this.db.services.filter((s) => s.projectId !== projectId);
    this.db.incidents = this.db.incidents.filter((i) => i.projectId !== projectId);
    this.persist();
    return true;
  }

  public getProjectMembers(projectId: string): ProjectMember[] {
    return this.db.members.filter((m) => m.projectId === projectId);
  }

  public addProjectMember(member: ProjectMember): ProjectMember {
    const existing = this.db.members.findIndex(
      (m) => m.projectId === member.projectId && m.userId === member.userId
    );
    if (existing >= 0) {
      this.db.members[existing] = member;
    } else {
      this.db.members.push(member);
    }
    this.persist();
    return member;
  }

  public getProjectInvitations(projectId?: string): ProjectInvitation[] {
    return projectId
      ? this.db.invitations.filter((i) => i.projectId === projectId)
      : this.db.invitations;
  }

  public createInvitation(inv: Omit<ProjectInvitation, 'invitationId' | 'createdAt' | 'status'>): ProjectInvitation {
    const created: ProjectInvitation = {
      ...inv,
      invitationId: `inv-${crypto.randomUUID().slice(0, 8)}`,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.db.invitations.unshift(created);
    this.persist();
    return created;
  }

  public getServices(projectId?: string): Service[] {
    return projectId ? this.db.services.filter((s) => s.projectId === projectId) : this.db.services;
  }

  public getServiceById(serviceId: string): Service | undefined {
    const lower = (serviceId || '').toLowerCase();
    return this.db.services.find((s) => s.serviceId === serviceId || s.serviceId.toLowerCase() === lower);
  }

  public createService(input: Omit<Service, 'serviceId' | 'createdAt' | 'updatedAt' | 'lastObservedAt'>): Service {
    const now = new Date().toISOString();
    const service: Service = {
      ...input,
      serviceId: `svc-${crypto.randomUUID().slice(0, 8)}`,
      lastObservedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.db.services.push(service);
    this.persist();
    return service;
  }

  public updateService(
    serviceId: string,
    patch: Partial<Pick<Service, 'serviceName' | 'description' | 'serviceType' | 'environment' | 'healthStatus' | 'repositoryRef' | 'monitoringEnabled'>>
  ): Service | undefined {
    const idx = this.db.services.findIndex((s) => s.serviceId === serviceId);
    if (idx === -1) return undefined;
    this.db.services[idx] = {
      ...this.db.services[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.db.services[idx];
  }

  public deleteService(serviceId: string): boolean {
    const idx = this.db.services.findIndex((s) => s.serviceId === serviceId);
    if (idx === -1) return false;
    this.db.services.splice(idx, 1);
    this.db.dependencies = this.db.dependencies.filter(
      (d) => d.sourceServiceId !== serviceId && d.targetServiceId !== serviceId
    );
    this.persist();
    return true;
  }

  public getDependencies(projectId?: string): ServiceDependency[] {
    return projectId ? this.db.dependencies.filter((d) => d.projectId === projectId) : this.db.dependencies;
  }

  public addDependency(input: Omit<ServiceDependency, 'dependencyId' | 'createdAt'>): ServiceDependency {
    const dep: ServiceDependency = {
      ...input,
      dependencyId: `dep-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db.dependencies.push(dep);
    this.persist();
    return dep;
  }

  public getIncidentsForUser(user: UserAccount): Incident[] {
    const allowedProjects = new Set(this.getProjectsForUser(user).map((p) => p.projectId));
    return this.db.incidents.filter((i) => allowedProjects.has(i.projectId));
  }

  public getIncidentById(incidentId: string): Incident | undefined {
    return this.db.incidents.find((i) => i.incidentId === incidentId);
  }

  public createIncident(input: Omit<Incident, 'incidentId' | 'createdAt' | 'updatedAt'>): Incident {
    const now = new Date().toISOString();
    const nextNum = this.db.incidents.length + 1;
    const incident: Incident = {
      ...input,
      priority: input.priority || (input.severity === 'critical' ? 'P1' : input.severity === 'high' ? 'P2' : 'P3'),
      slaTargetMinutes: input.slaTargetMinutes || (input.severity === 'critical' ? 30 : input.severity === 'high' ? 60 : 120),
      slaStatus: input.slaStatus || 'within_sla',
      incidentId: `INC-${String(nextNum).padStart(3, '0')}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
    };
    this.db.incidents.unshift(incident);
    this.persist();
    return incident;
  }

  public updateIncident(
    incidentId: string,
    patch: Partial<
      Pick<
        Incident,
        | 'title'
        | 'description'
        | 'severity'
        | 'status'
        | 'assignedUserId'
        | 'environment'
        | 'priority'
        | 'deadlineAt'
        | 'slaTargetMinutes'
        | 'slaStatus'
      >
    >
  ): Incident | undefined {
    const idx = this.db.incidents.findIndex((i) => i.incidentId === incidentId);
    if (idx === -1) return undefined;
    this.db.incidents[idx] = {
      ...this.db.incidents[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.db.incidents[idx];
  }

  public getLogs(filters: { projectId?: string; incidentId?: string }): LogRecord[] {
    return this.db.logs.filter((l) => {
      if (filters.projectId && l.projectId && l.projectId !== filters.projectId && l.projectId.toLowerCase() !== filters.projectId.toLowerCase()) return false;
      if (filters.incidentId && l.incidentId && l.incidentId !== filters.incidentId) return false;
      return true;
    });
  }

  public addLog(log: Omit<LogRecord, 'logId'>): LogRecord {
    const created: LogRecord = {
      ...log,
      logId: `log-${crypto.randomUUID().slice(0, 8)}`,
    };
    this.db.logs.unshift(created);
    this.persist();
    return created;
  }

  public getMetrics(filters: { projectId?: string; incidentId?: string }): MetricSeries[] {
    return this.db.metrics.filter((m) => {
      if (filters.projectId && m.projectId && m.projectId !== filters.projectId && m.projectId.toLowerCase() !== filters.projectId.toLowerCase()) return false;
      if (filters.incidentId && m.incidentId && m.incidentId !== filters.incidentId) return false;
      return true;
    });
  }

  public getTraces(filters: { projectId?: string; incidentId?: string }): TraceSpan[] {
    return this.db.traces.filter((t) => {
      if (filters.projectId && t.projectId && t.projectId !== filters.projectId && t.projectId.toLowerCase() !== filters.projectId.toLowerCase()) return false;
      if (filters.incidentId && t.incidentId && t.incidentId !== filters.incidentId) return false;
      return true;
    });
  }

  public getDeployments(filters: { projectId?: string; serviceId?: string }): DeploymentRecord[] {
    return this.db.deployments.filter((d) => {
      if (filters.projectId && d.projectId && d.projectId !== filters.projectId && d.projectId.toLowerCase() !== filters.projectId.toLowerCase()) return false;
      if (filters.serviceId && d.serviceId && d.serviceId !== filters.serviceId) return false;
      return true;
    });
  }

  public addDeployment(input: Omit<DeploymentRecord, 'deploymentId'>): DeploymentRecord {
    const created: DeploymentRecord = {
      ...input,
      deploymentId: `dep-${crypto.randomUUID().slice(0, 8)}`,
    };
    this.db.deployments.unshift(created);
    this.persist();
    return created;
  }

  public getHypotheses(incidentId?: string): Hypothesis[] {
    const list = incidentId
      ? this.db.hypotheses.filter((h) => h.incidentId === incidentId)
      : this.db.hypotheses;
    return [...list].sort((a, b) => a.rank - b.rank);
  }

  public replaceHypotheses(incidentId: string, nextHypotheses: Hypothesis[]): Hypothesis[] {
    this.db.hypotheses = this.db.hypotheses.filter((h) => h.incidentId !== incidentId);
    this.db.hypotheses.push(...nextHypotheses);
    this.persist();
    return nextHypotheses;
  }

  public addHypothesis(hypothesis: Hypothesis): Hypothesis {
    this.db.hypotheses.push(hypothesis);
    this.persist();
    return hypothesis;
  }

  public getInvestigationSteps(incidentId: string): InvestigationStep[] {
    return this.db.investigationSteps
      .filter((s) => s.incidentId === incidentId)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }

  public addInvestigationStep(step: Omit<InvestigationStep, 'stepId'>): InvestigationStep {
    const created: InvestigationStep = {
      ...step,
      stepId: `step-${crypto.randomUUID().slice(0, 8)}`,
    };
    this.db.investigationSteps.push(created);
    this.persist();
    return created;
  }

  public getInvestigationRuns(incidentId?: string): InvestigationRun[] {
    const list = incidentId
      ? this.db.investigationRuns.filter((r) => r.incidentId === incidentId)
      : this.db.investigationRuns;
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public addInvestigationRun(run: InvestigationRun): InvestigationRun {
    this.db.investigationRuns.unshift(run);
    this.persist();
    return run;
  }

  public getReproductionRuns(incidentId?: string): ReproductionRun[] {
    const list = incidentId
      ? this.db.reproductionRuns.filter((r) => r.incidentId === incidentId)
      : this.db.reproductionRuns;
    return [...list].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  public addReproductionRun(run: ReproductionRun): ReproductionRun {
    this.db.reproductionRuns.unshift(run);
    this.persist();
    return run;
  }

  public getRemediations(incidentId?: string): RemediationProposal[] {
    const list = incidentId
      ? this.db.remediations.filter((r) => r.incidentId === incidentId)
      : this.db.remediations;
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getRemediationById(remediationId: string): RemediationProposal | undefined {
    return this.db.remediations.find((r) => r.remediationId === remediationId);
  }

  public addRemediation(proposal: RemediationProposal): RemediationProposal {
    this.db.remediations.unshift(proposal);
    this.persist();
    return proposal;
  }

  public updateRemediation(
    remediationId: string,
    patch: Partial<RemediationProposal>
  ): RemediationProposal | undefined {
    const idx = this.db.remediations.findIndex((r) => r.remediationId === remediationId);
    if (idx === -1) return undefined;
    this.db.remediations[idx] = {
      ...this.db.remediations[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.db.remediations[idx];
  }

  public getTestRuns(filter: { remediationId?: string; incidentId?: string }): TestRun[] {
    return this.db.testRuns
      .filter((t) => {
        if (filter.remediationId && t.remediationId !== filter.remediationId) return false;
        if (filter.incidentId && t.incidentId !== filter.incidentId) return false;
        return true;
      })
      .sort((a, b) => b.executedAt.localeCompare(a.executedAt));
  }

  public addTestRuns(runs: TestRun[]): TestRun[] {
    this.db.testRuns.unshift(...runs);
    this.persist();
    return runs;
  }

  public getVerifications(incidentId?: string): VerificationResult[] {
    const list = incidentId
      ? this.db.verifications.filter((v) => v.incidentId === incidentId)
      : this.db.verifications;
    return [...list].sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));
  }

  public addVerification(result: VerificationResult): VerificationResult {
    this.db.verifications.unshift(result);
    this.persist();
    return result;
  }

  public getComments(incidentId: string): IncidentComment[] {
    return this.db.comments
      .filter((c) => c.incidentId === incidentId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  public addComment(comment: Omit<IncidentComment, 'commentId' | 'createdAt'>): IncidentComment {
    const created: IncidentComment = {
      ...comment,
      commentId: `cmt-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db.comments.push(created);
    this.persist();
    return created;
  }

  public getNotifications(user: UserAccount): NotificationItem[] {
    return this.db.notifications
      .filter((n) => n.userId === user.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public addNotification(item: Omit<NotificationItem, 'notificationId' | 'createdAt'>): NotificationItem {
    const created: NotificationItem = {
      ...item,
      notificationId: `notif-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db.notifications.unshift(created);
    this.persist();
    return created;
  }

  public markNotificationRead(notificationId: string, user: UserAccount): boolean {
    const idx = this.db.notifications.findIndex((n) => n.notificationId === notificationId);
    if (idx === -1) return false;
    if (user.role !== 'administrator' && this.db.notifications[idx].userId !== user.userId) {
      return false;
    }
    this.db.notifications[idx].readStatus = true;
    this.persist();
    return true;
  }

  public markAllNotificationsRead(user: UserAccount) {
    this.db.notifications = this.db.notifications.map((n) =>
      n.userId === user.userId ? { ...n, readStatus: true } : n
    );
    this.persist();
  }

  public getAuditLogs(user: UserAccount): AuditLogEntry[] {
    const allowedProjects = new Set(this.getProjectsForUser(user).map((p) => p.projectId));
    return this.db.auditLogs
      .filter(
        (a) =>
          user.role === 'administrator' ||
          a.userId === user.userId ||
          (a.projectId && allowedProjects.has(a.projectId))
      )
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public appendAuditLog(entry: Omit<AuditLogEntry, 'auditId' | 'timestamp'>): AuditLogEntry {
    const created: AuditLogEntry = {
      ...entry,
      auditId: `aud-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
    };
    this.db.auditLogs.unshift(created);
    this.persist();
    return created;
  }

  public getIntegrations(projectId?: string): IntegrationConfig[] {
    return projectId
      ? this.db.integrations.filter((i) => i.projectId === projectId)
      : this.db.integrations;
  }

  public getIntegrationById(integrationId: string): IntegrationConfig | undefined {
    return this.db.integrations.find((i) => i.integrationId === integrationId);
  }

  public upsertIntegration(config: IntegrationConfig): IntegrationConfig {
    const idx = this.db.integrations.findIndex((i) => i.integrationId === config.integrationId);
    if (idx >= 0) {
      this.db.integrations[idx] = config;
    } else {
      this.db.integrations.push(config);
    }
    this.persist();
    return config;
  }

  public deleteIntegration(integrationId: string): boolean {
    const idx = this.db.integrations.findIndex((i) => i.integrationId === integrationId);
    if (idx === -1) return false;
    this.db.integrations.splice(idx, 1);
    this.persist();
    return true;
  }

  public getSafetyPolicy(): SafetyPolicy {
    return this.db.safetyPolicy;
  }

  public updateSafetyPolicy(patch: Partial<Omit<SafetyPolicy, 'allowAutoProductionDeploy'>>): SafetyPolicy {
    this.db.safetyPolicy = {
      ...this.db.safetyPolicy,
      ...patch,
      allowAutoProductionDeploy: false,
    };
    this.persist();
    return this.db.safetyPolicy;
  }

  public getAiConfiguration(): AiConfiguration {
    return this.db.aiConfiguration;
  }

  public updateAiConfiguration(patch: Partial<AiConfiguration>): AiConfiguration {
    this.db.aiConfiguration = {
      ...this.db.aiConfiguration,
      ...patch,
    };
    this.persist();
    return this.db.aiConfiguration;
  }

  public getSecurityEvents(): SecurityEvent[] {
    return [...(this.db.securityEvents || [])].sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp)
    );
  }

  public appendSecurityEvent(evt: Omit<SecurityEvent, 'eventId' | 'timestamp'>): SecurityEvent {
    const created: SecurityEvent = {
      ...evt,
      eventId: `sec-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
    };
    this.db.securityEvents.unshift(created);
    this.persist();
    return created;
  }

  public getContainers(projectId?: string): ContainerMetric[] {
    const list = this.db.containers || [];
    return projectId ? list.filter((c) => c.projectId === projectId) : list;
  }

  public restartContainer(containerId: string): ContainerMetric | undefined {
    const idx = (this.db.containers || []).findIndex((c) => c.containerId === containerId);
    if (idx === -1) return undefined;
    const current = this.db.containers[idx];
    this.db.containers[idx] = {
      ...current,
      status: 'running',
      restarts: current.restarts + 1,
      uptimeHours: 0,
      lastEvent: 'Controlled rolling restart triggered via Engineer portal',
    };
    this.persist();
    return this.db.containers[idx];
  }

  public getAllRaw(): PersistedDatabase {
    return this.db;
  }
}

export const store = new PersistenceStore();
