import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Cpu,
  CreditCard,
  HeartPulse,
  KeyRound,
  Plug,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  DonutChart,
  FeatureBanner,
  HorizontalBarChart,
  TrendLineChart,
} from '../../components/charts/VisualWidgets';
import type { AppRoute } from '../../components/Layout';
import type { RoleRouteId } from '../../components/RoleLayouts';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import type {
  AiConfiguration,
  AuditLogEntry,
  Organization,
  Permission,
  SafetyPolicy,
  SecurityEvent,
  UserAccount,
  UserRole,
} from '../../types/incidentpilot';
import { IncidentDetailPage } from '../IncidentsPages';
import {
  AuditHistoryPage,
  IntegrationsPage,
  NotificationsPage,
} from '../PlatformAdminPages';
import {
  ProjectDetailPage,
  ProjectsPage,
  ServiceDetailPage,
} from '../ProjectsServicesPages';

interface SystemHealthPayload {
  backendStatus: string;
  databaseStatus: string;
  authStatus: string;
  apiLatencyP95Ms: number;
  errorRatePct: number;
  systemAvailabilityPct: number;
  backgroundQueueStatus: string;
  totalUsers: number;
  activeUsers: number;
  totalOrganizations: number;
  totalWorkspaces: number;
  totalIncidents: number;
  activeIntegrations: number;
  failedIntegrations: number;
  pendingAccessRequests: number;
  aiStatus: { provider: string; model: string; isConfigured: boolean };
  aiConfiguration: AiConfiguration;
  uptimeSeconds: number;
}

interface BillingUsagePayload {
  organizations: Organization[];
  workspaceConsumption: Array<{
    projectId: string;
    projectName: string;
    organizationId?: string;
    incidentsCount: number;
    servicesCount: number;
    logsCount: number;
    estimatedStorageGb: number;
  }>;
  summary: {
    planTier: string;
    totalInvestigationsUsed: number;
    totalInvestigationsQuota: number;
    totalStorageUsedGb: number;
    totalStorageLimitGb: number;
    tokensUsedToday: number;
    dailyTokenBudget: number;
  };
}

const ALL_PERMISSIONS: Permission[] = [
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
];

const ENGINEER_GRANTABLE_PERMISSIONS: Permission[] = [
  'investigations:start',
  'reproduction:run',
  'remediation:propose',
  'tests:run',
  'verification:run',
  'code:review',
  'infra:simulate',
  'services:manage',
  'services:register',
  'incidents:create',
  'incidents:edit',
  'deployments:approve',
  'remediation:approve',
  'reports:export',
];

const ALL_ROLES: UserRole[] = ['administrator', 'engineering_manager', 'engineer'];

const ROLE_LABELS: Record<UserRole, string> = {
  administrator: 'Admin',
  engineering_manager: 'Engineering Manager',
  engineer: 'Engineer',
};

export const AdminPortalPages: React.FC<{
  route: RoleRouteId;
  selectedProjectId: string;
  selectedServiceId?: string;
  selectedIncidentId?: string;
  onSelectProject: (id: string) => void;
  onSelectIncident?: (id: string) => void;
  onNavigate: (route: RoleRouteId) => void;
}> = ({
  route,
  selectedProjectId,
  selectedServiceId = '',
  selectedIncidentId = 'INC-104',
  onSelectProject,
  onSelectIncident,
  onNavigate,
}) => {
  const { user, refreshProfile } = useAuth();
  const { projects, allIncidents, allServices, integrations, syncVersion, refreshWorkspace } =
    useWorkspace();

  const [usersTab, setUsersTab] = useState<'directory' | 'engineer-perms' | 'role-matrix'>('directory');
  const [workspacesTab, setWorkspacesTab] = useState<'orgs' | 'workspaces' | 'billing'>('orgs');
  const [integrationsTab, setIntegrationsTab] = useState<'connectors' | 'health' | 'ai-notifications'>(
    'connectors'
  );
  const [governanceTab, setGovernanceTab] = useState<'audit' | 'security-policy' | 'reports-profile'>(
    'audit'
  );

  const [health, setHealth] = useState<SystemHealthPayload | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [rolePerms, setRolePerms] = useState<Record<UserRole, Permission[]> | null>(null);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [aiConfig, setAiConfig] = useState<AiConfiguration | null>(null);
  const [safetyPolicy, setSafetyPolicy] = useState<SafetyPolicy | null>(null);
  const [billing, setBilling] = useState<BillingUsagePayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('engineer');
  const [newUserTitle, setNewUserTitle] = useState('');
  const [selectedEngineerId, setSelectedEngineerId] = useState('');

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgPlan, setNewOrgPlan] = useState<'Enterprise' | 'Growth' | 'Sandbox Demo'>('Growth');
  const [newOrgQuota, setNewOrgQuota] = useState(250);

  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileTitle, setProfileTitle] = useState(user?.title || '');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapAdminAppRoute = (r: AppRoute): RoleRouteId => {
    if (r === 'project-detail') return 'project-detail';
    if (r === 'service-detail') return 'service-detail';
    if (r === 'incident-detail') return 'incident-detail';
    if (r === 'integrations') return 'admin-integrations';
    if (r === 'audit') return 'admin-governance';
    if (r === 'notifications') return 'admin-integrations';
    if (r === 'settings') return 'admin-governance';
    return 'admin-overview';
  };

  const loadAdminData = async () => {
    try {
      const [healthRes, usersRes, orgsRes, permsRes, secRes, aiRes, settingsRes, billRes, auditRes] =
        await Promise.all([
          apiRequest<SystemHealthPayload>('/api/admin/system-health'),
          apiRequest<{ users: UserAccount[] }>('/api/admin/users'),
          apiRequest<{ organizations: Organization[] }>('/api/admin/organizations'),
          apiRequest<{ rolePermissions: Record<UserRole, Permission[]> }>('/api/admin/roles/permissions'),
          apiRequest<{ securityEvents: SecurityEvent[] }>('/api/admin/security-events'),
          apiRequest<{ aiConfiguration: AiConfiguration }>('/api/admin/ai-config'),
          apiRequest<{ safetyPolicy: SafetyPolicy }>('/api/admin/settings'),
          apiRequest<BillingUsagePayload>('/api/admin/billing-usage'),
          apiRequest<{ auditLogs: AuditLogEntry[] }>('/api/audit'),
        ]);
      setHealth(healthRes);
      setUsers(usersRes?.users || []);
      setOrgs(orgsRes?.organizations || []);
      setRolePerms(permsRes?.rolePermissions || {});
      setSecurityEvents(secRes?.securityEvents || []);
      setAiConfig(aiRes?.aiConfiguration || null);
      setSafetyPolicy(settingsRes?.safetyPolicy || null);
      setBilling(billRes || null);
      setAuditLogs(auditRes?.auditLogs || []);
      const engineers = (usersRes?.users || []).filter((u) => u.role === 'engineer');
      if (!selectedEngineerId && engineers.length > 0) {
        setSelectedEngineerId(engineers[0].userId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load admin telemetry.');
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [route, syncVersion]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (q && !`${u.name} ${u.email} ${u.title || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, userSearch, userRoleFilter]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          title: newUserTitle || undefined,
        }),
      });
      setShowCreateUser(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserTitle('');
      setFeedback('Provisioned new user account and synced across portals.');
      await loadAdminData();
      await refreshWorkspace({ silent: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to provision user.');
    }
  };

  const handleToggleUserActive = async (target: UserAccount) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/users/${target.userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: target.active === false }),
      });
      setFeedback(`Updated account status for ${target.email}.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const handleChangeUserRole = async (userId: string, role: UserRole) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setFeedback(`Updated user role to ${ROLE_LABELS[role]}.`);
      await loadAdminData();
      await refreshWorkspace({ silent: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to change role.');
    }
  };

  const handleToggleUserPermission = async (target: UserAccount, perm: Permission) => {
    if (!rolePerms) return;
    setErrorMsg(null);
    const base = target.customPermissions ?? rolePerms[target.role] ?? [];
    const next = new Set(base);
    if (next.has(perm)) {
      next.delete(perm);
    } else {
      next.add(perm);
    }
    try {
      await apiRequest(`/api/admin/users/${target.userId}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: Array.from(next) }),
      });
      setFeedback(`Updated granular permissions for ${target.name}.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update engineer permissions.');
    }
  };

  const handleToggleRolePermission = async (role: UserRole, perm: Permission) => {
    if (!rolePerms) return;
    setErrorMsg(null);
    const current = new Set(rolePerms[role] || []);
    if (current.has(perm)) {
      current.delete(perm);
    } else {
      current.add(perm);
    }
    try {
      const res = await apiRequest<{ rolePermissions: Record<UserRole, Permission[]> }>(
        `/api/admin/roles/permissions/${role}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ permissions: Array.from(current) }),
        }
      );
      setRolePerms(res.rolePermissions);
      setFeedback(`Updated dynamic permissions for ${ROLE_LABELS[role]}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Permission update rejected.');
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/api/admin/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: newOrgName,
          plan: newOrgPlan,
          monthlyQuotaInvestigations: newOrgQuota,
        }),
      });
      setNewOrgName('');
      setFeedback('Created new tenant organization.');
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create organization.');
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiConfig) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ aiConfiguration: AiConfiguration }>('/api/admin/ai-config', {
        method: 'PATCH',
        body: JSON.stringify(aiConfig),
      });
      setAiConfig(res.aiConfiguration);
      setFeedback('Saved AI provider & token quota governance settings.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update AI settings.');
    }
  };

  const handleSaveSafetyPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!safetyPolicy) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ safetyPolicy: SafetyPolicy }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(safetyPolicy),
      });
      setSafetyPolicy(res.safetyPolicy);
      setFeedback('Saved execution sandbox safety policy.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update safety policy.');
    }
  };

  const handleResetDemo = async () => {
    setErrorMsg(null);
    try {
      await apiRequest('/api/admin/workspace/reset-sample', { method: 'POST' });
      await refreshWorkspace();
      await loadAdminData();
      setFeedback('Demo workspaces and ShopFlow seed data (including INC-104) restored.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset sample data.');
    }
  };

  const statusFeedbackBar = (
    <>
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded text-xs text-emerald-900 font-medium">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded text-xs text-rose-900 font-medium">
          {errorMsg}
        </div>
      )}
    </>
  );

  const tabBtn = (active: boolean) =>
    `px-3.5 py-2 text-xs font-semibold rounded border whitespace-nowrap transition-colors ${
      active
        ? 'bg-slate-950 text-amber-300 border-slate-950'
        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
    }`;

  if (route === 'project-detail') {
    return (
      <ProjectDetailPage
        projectId={selectedProjectId || projects[0]?.projectId || ''}
        onNavigate={(r) => onNavigate(mapAdminAppRoute(r))}
      />
    );
  }

  if (route === 'service-detail') {
    return (
      <ServiceDetailPage
        serviceId={selectedServiceId || allServices[0]?.serviceId || ''}
        onNavigate={(r) => onNavigate(mapAdminAppRoute(r))}
        onSelectIncident={(id) => onSelectIncident?.(id)}
      />
    );
  }

  if (route === 'incident-detail') {
    return (
      <IncidentDetailPage
        incidentId={selectedIncidentId || allIncidents[0]?.incidentId || 'INC-104'}
        onNavigate={(r) => onNavigate(mapAdminAppRoute(r))}
      />
    );
  }

  if (route === 'admin-users') {
    const engineers = users.filter((u) => u.role === 'engineer');
    const activeEngineer = engineers.find((e) => e.userId === selectedEngineerId) || engineers[0];

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Identity, Granular Engineer Grants & RBAC"
          title="User & Access Management"
          subtitle="Provision accounts across the 3 portals, assign granular capabilities per Engineer, and govern global role RBAC boundaries."
          gradientClass="from-rose-950 via-zinc-900 to-neutral-950"
          accentBarClass="bg-rose-400"
          rightSlot={
            <button
              onClick={() => {
                setUsersTab('directory');
                setShowCreateUser((v) => !v);
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded hover:bg-amber-300 flex items-center gap-1.5 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {showCreateUser ? 'Close Form' : 'Provision User'}
            </button>
          }
        />

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setUsersTab('directory')} className={tabBtn(usersTab === 'directory')}>
            Users Directory ({users.length})
          </button>
          <button
            onClick={() => setUsersTab('engineer-perms')}
            className={tabBtn(usersTab === 'engineer-perms')}
          >
            Granular Engineer Permissions
          </button>
          <button onClick={() => setUsersTab('role-matrix')} className={tabBtn(usersTab === 'role-matrix')}>
            Global Role RBAC Matrix
          </button>
        </div>

        {statusFeedbackBar}

        {usersTab === 'directory' && (
          <>
            {showCreateUser && (
              <form
                onSubmit={handleCreateUser}
                className="bg-white border border-purple-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs"
              >
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Work Email</label>
                  <input
                    required
                    type="email"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="priya@acme-ops.io"
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Initial Password (min 8)</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Portal Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Engineering Title</label>
                  <input
                    value={newUserTitle}
                    onChange={(e) => setNewUserTitle(e.target.value)}
                    placeholder="Senior Incident Engineer"
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 bg-purple-700 hover:bg-purple-800 text-white font-semibold rounded"
                  >
                    Create Provisioned User
                  </button>
                </div>
              </form>
            )}

            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3 text-xs">
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by name, email, or title..."
                className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded"
              />
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded"
              >
                <option value="all">All Roles ({users.length})</option>
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-mono text-[11px]">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Portal Role</th>
                    <th className="px-4 py-3">Auth Source</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.userId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {u.email} {u.title ? `· ${u.title}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          onChange={(e) => void handleChangeUserRole(u.userId, e.target.value as UserRole)}
                          className="px-2 py-1 border border-slate-300 rounded font-mono text-[11px]"
                        >
                          {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{u.authSource}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {u.lastLoginAt ? (u.lastLoginAt || '').slice(0, 16).replace('T', ' ') : 'Never'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono rounded-xs ${
                            u.active !== false
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {u.active !== false ? 'ACTIVE' : 'SUSPENDED'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          disabled={u.userId === user?.userId}
                          onClick={() => void handleToggleUserActive(u)}
                          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40"
                        >
                          {u.active !== false ? 'Suspend' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {usersTab === 'engineer-perms' && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Per-Engineer Granular Capability Overrides</h2>
                <p className="text-xs text-slate-600">
                  Assign or revoke specialized engineering permissions (code review, infra simulation, deployment approval, service health management) per engineer.
                </p>
              </div>
              <select
                value={activeEngineer?.userId || ''}
                onChange={(e) => setSelectedEngineerId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded text-xs font-medium"
              >
                {engineers.map((eng) => (
                  <option key={eng.userId} value={eng.userId}>
                    {eng.name} ({eng.email})
                  </option>
                ))}
              </select>
            </div>

            {activeEngineer && rolePerms ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {ENGINEER_GRANTABLE_PERMISSIONS.map((perm) => {
                  const effective =
                    activeEngineer.customPermissions ?? rolePerms[activeEngineer.role] ?? [];
                  const granted = effective.includes(perm);
                  return (
                    <label
                      key={perm}
                      className={`p-3 border rounded flex items-center justify-between cursor-pointer ${
                        granted
                          ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="font-mono font-medium">{perm}</span>
                      <input
                        type="checkbox"
                        checked={granted}
                        onChange={() => void handleToggleUserPermission(activeEngineer, perm)}
                        className="w-4 h-4 accent-emerald-700"
                      />
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-600">No engineers found to configure.</p>
            )}
          </div>
        )}

        {usersTab === 'role-matrix' && rolePerms && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-white font-mono text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3">Permission Capability</th>
                  {ALL_ROLES.map((r) => (
                    <th key={r} className="px-4 py-3 text-center">
                      {ROLE_LABELS[r]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ALL_PERMISSIONS.map((perm) => (
                  <tr key={perm} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-900 font-medium">{perm}</td>
                    {ALL_ROLES.map((r) => {
                      const checked = rolePerms[r]?.includes(perm);
                      const lockedAdminOnly =
                        (perm === 'platform:admin' || perm === 'users:manage') && r !== 'administrator';
                      const lockedSelfAdmin =
                        r === 'administrator' && (perm === 'platform:admin' || perm === 'users:manage');
                      return (
                        <td key={r} className="px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(checked)}
                            disabled={lockedAdminOnly || lockedSelfAdmin}
                            onChange={() => void handleToggleRolePermission(r, perm)}
                            className="w-4 h-4 accent-purple-700 cursor-pointer disabled:opacity-40"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (route === 'admin-workspaces') {
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Multi-Tenant Organizations, Workspaces & Quotas"
          title="Organization & Workspace Management"
          subtitle="Manage tenant organizations, isolated incident workspaces, monthly investigation quotas, and storage consumption."
          gradientClass="from-violet-950 via-zinc-900 to-slate-950"
          accentBarClass="bg-amber-400"
        />

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setWorkspacesTab('orgs')} className={tabBtn(workspacesTab === 'orgs')}>
            Organizations &amp; Quotas ({orgs.length})
          </button>
          <button
            onClick={() => setWorkspacesTab('workspaces')}
            className={tabBtn(workspacesTab === 'workspaces')}
          >
            Workspaces ({projects.length})
          </button>
          <button onClick={() => setWorkspacesTab('billing')} className={tabBtn(workspacesTab === 'billing')}>
            Usage &amp; Billing
          </button>
        </div>

        {statusFeedbackBar}

        {workspacesTab === 'orgs' && (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateOrg}
              className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end"
            >
              <div>
                <label className="block font-medium text-slate-700 mb-1">Organization Name</label>
                <input
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="Acme Cloud Engineering"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Subscription Tier</label>
                <select
                  value={newOrgPlan}
                  onChange={(e) => setNewOrgPlan(e.target.value as 'Enterprise' | 'Growth' | 'Sandbox Demo')}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                >
                  <option value="Enterprise">Enterprise</option>
                  <option value="Growth">Growth</option>
                  <option value="Sandbox Demo">Sandbox Demo</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Monthly AI Quota</label>
                <input
                  type="number"
                  min={50}
                  value={newOrgQuota}
                  onChange={(e) => setNewOrgQuota(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <button
                type="submit"
                className="py-2 px-4 bg-purple-700 hover:bg-purple-800 text-white font-semibold rounded"
              >
                Create Organization
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {orgs.map((org) => {
                const pct = Math.min(
                  100,
                  Math.round((org.usedInvestigations / Math.max(org.monthlyQuotaInvestigations, 1)) * 100)
                );
                return (
                  <div key={org.organizationId} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono text-purple-700 uppercase">{org.plan}</div>
                        <h3 className="font-display text-base font-bold text-slate-900">{org.name}</h3>
                        <div className="text-[11px] font-mono text-slate-500">
                          slug: {org.slug} · id: {org.organizationId}
                        </div>
                      </div>
                      <Building2 className="w-5 h-5 text-purple-600" />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-100 font-mono">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Members</span>
                        <span className="font-bold text-slate-900">{(org.memberIds || []).length}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Workspaces</span>
                        <span className="font-bold text-slate-900">{(org.workspaceIds || []).length}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Storage</span>
                        <span className="font-bold text-slate-900">
                          {org.storageUsedGb}/{org.storageLimitGb} GB
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-mono mb-1">
                        <span className="text-slate-600">Monthly AI Investigations</span>
                        <span className="text-slate-900 font-semibold">
                          {org.usedInvestigations} / {org.monthlyQuotaInvestigations} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                        <div className="h-full bg-purple-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {workspacesTab === 'workspaces' && (
          <ProjectsPage
            onNavigate={(r) => onNavigate(mapAdminAppRoute(r))}
            onSelectProject={onSelectProject}
          />
        )}

        {workspacesTab === 'billing' && billing && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Platform Plan</div>
                <div className="text-lg font-bold text-purple-800 mt-1">{billing.summary.planTier}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Investigations Quota</div>
                <div className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                  {billing.summary.totalInvestigationsUsed} / {billing.summary.totalInvestigationsQuota}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Telemetry Storage</div>
                <div className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                  {billing.summary.totalStorageUsedGb} / {billing.summary.totalStorageLimitGb} GB
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">AI Tokens Today</div>
                <div className="text-xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
                  {billing.summary.tokensUsedToday.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Services</th>
                    <th className="px-4 py-3">Incidents</th>
                    <th className="px-4 py-3">Log Records</th>
                    <th className="px-4 py-3 text-right">Storage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {billing.workspaceConsumption.map((w) => (
                    <tr key={w.projectId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">{w.projectName}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{w.servicesCount}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{w.incidentsCount}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{w.logsCount}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{w.estimatedStorageGb} GB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (route === 'admin-integrations') {
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Connectors, Telemetry Health & AI Engine"
          title="Integrations & System Health"
          subtitle="Validate OpenTelemetry, Prometheus, GitHub, and Gemini AI endpoints, inspect runtime health, and tune AI parameters."
          gradientClass="from-teal-950 via-slate-900 to-zinc-950"
          accentBarClass="bg-teal-400"
          rightSlot={
            <button
              onClick={() => void loadAdminData()}
              className="px-3 py-1.5 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Health
            </button>
          }
        />

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setIntegrationsTab('connectors')}
            className={tabBtn(integrationsTab === 'connectors')}
          >
            Integrations Manager ({integrations.length})
          </button>
          <button onClick={() => setIntegrationsTab('health')} className={tabBtn(integrationsTab === 'health')}>
            System Health Telemetry
          </button>
          <button
            onClick={() => setIntegrationsTab('ai-notifications')}
            className={tabBtn(integrationsTab === 'ai-notifications')}
          >
            AI Configuration &amp; Alerts
          </button>
        </div>

        {statusFeedbackBar}

        {integrationsTab === 'connectors' && <IntegrationsPage />}

        {integrationsTab === 'health' && health && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Backend API</div>
                <div className="text-xl font-bold text-emerald-700 mt-1 uppercase">{health.backendStatus}</div>
                <div className="text-xs text-slate-500 mt-1 font-mono">p95 latency: {health.apiLatencyP95Ms} ms</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Store &amp; Auth</div>
                <div className="text-xl font-bold text-emerald-700 mt-1 uppercase">{health.databaseStatus}</div>
                <div className="text-xs text-slate-500 mt-1 font-mono">Uptime: {health.uptimeSeconds}s</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Error Rate</div>
                <div className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{health.errorRatePct}%</div>
                <div className="text-xs text-slate-500 mt-1 font-mono">
                  Availability: {health.systemAvailabilityPct}%
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">AI Engine Mode</div>
                <div className="text-base font-bold text-teal-800 mt-1 font-mono">
                  {health.aiStatus.isConfigured ? 'Gemini Live Key Ready' : 'Sample Simulation'}
                </div>
                <div className="text-xs text-slate-500 mt-1 font-mono truncate">{health.aiStatus.model}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <TrendLineChart
                title="Control-Plane API p95 Latency (ms)"
                subtitle="Observed rolling backend gateway response intervals"
                strokeColor="#0f766e"
                unit="ms"
                points={[
                  { label: '09:00', value: 31 },
                  { label: '10:00', value: 29 },
                  { label: '11:00', value: 34 },
                  { label: '12:00', value: 27 },
                  { label: '13:00', value: 25 },
                  { label: 'Now', value: health.apiLatencyP95Ms },
                ]}
              />
              <HorizontalBarChart
                title="Platform Resource Footprint"
                subtitle="Active records across multi-workspace control plane"
                items={[
                  { label: 'Registered Users', value: health.totalUsers, colorClass: 'bg-teal-600' },
                  { label: 'Workspaces', value: health.totalWorkspaces, colorClass: 'bg-amber-500' },
                  { label: 'Tracked Incidents', value: health.totalIncidents, colorClass: 'bg-rose-600' },
                  { label: 'Integrations', value: integrations.length, colorClass: 'bg-indigo-600' },
                ]}
              />
            </div>
          </div>
        )}

        {integrationsTab === 'ai-notifications' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {aiConfig && (
              <form
                onSubmit={handleSaveAiConfig}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">AI Investigation Engine Settings</h2>
                  <Cpu className="w-4 h-4 text-teal-700" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Gemini Model Alias</label>
                  <input
                    value={aiConfig.model}
                    onChange={(e) => setAiConfig({ ...aiConfig, model: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Confidence Cutoff</label>
                    <input
                      type="number"
                      step="0.05"
                      min={0.3}
                      max={0.99}
                      value={aiConfig.confidenceThreshold}
                      onChange={(e) => setAiConfig({ ...aiConfig, confidenceThreshold: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Max Hypotheses / Run</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={aiConfig.maxHypothesesPerRun}
                      onChange={(e) => setAiConfig({ ...aiConfig, maxHypothesesPerRun: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Daily Token Budget</label>
                  <input
                    type="number"
                    min={10000}
                    step={50000}
                    value={aiConfig.dailyTokenBudget}
                    onChange={(e) => setAiConfig({ ...aiConfig, dailyTokenBudget: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={aiConfig.autoCorrelateDeployments}
                    onChange={(e) => setAiConfig({ ...aiConfig, autoCorrelateDeployments: e.target.checked })}
                  />
                  <span>Automatically include deployment commit diffs in correlation prompts</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={aiConfig.requireEvidenceCitations}
                    onChange={(e) => setAiConfig({ ...aiConfig, requireEvidenceCitations: e.target.checked })}
                  />
                  <span>Require explicit log/trace ID citations on every ranked hypothesis</span>
                </label>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded"
                >
                  Save AI Configuration
                </button>
              </form>
            )}
            <NotificationsPage />
          </div>
        )}
      </div>
    );
  }

  if (route === 'admin-governance') {
    const downloadJsonReport = () => {
      const blob = new Blob(
        [
          JSON.stringify(
            { generatedAt: new Date().toISOString(), health, usersCount: users.length, organizations: orgs, billing },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'incidentpilot-admin-system-report.json';
      a.click();
      URL.revokeObjectURL(url);
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
      e.preventDefault();
      setErrorMsg(null);
      try {
        await apiRequest('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify({ name: profileName, title: profileTitle }),
        });
        await refreshProfile();
        setFeedback('Administrator profile preferences updated.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile.');
      }
    };

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Immutable Ledger, Guardrails & Compliance"
          title="Security, Audit & Reports"
          subtitle="Review immutable cross-portal audit logs, sandbox safety guardrails, security interceptions, and exportable compliance reports."
          gradientClass="from-zinc-950 via-neutral-900 to-amber-950"
          accentBarClass="bg-amber-400"
          rightSlot={
            <button
              onClick={downloadJsonReport}
              className="px-3.5 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded hover:bg-amber-300 whitespace-nowrap"
            >
              Export System JSON Report
            </button>
          }
        />

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setGovernanceTab('audit')} className={tabBtn(governanceTab === 'audit')}>
            Audit History ({auditLogs.length})
          </button>
          <button
            onClick={() => setGovernanceTab('security-policy')}
            className={tabBtn(governanceTab === 'security-policy')}
          >
            Security Events &amp; Safety Policy
          </button>
          <button
            onClick={() => setGovernanceTab('reports-profile')}
            className={tabBtn(governanceTab === 'reports-profile')}
          >
            Governance Charts &amp; Admin Settings
          </button>
        </div>

        {statusFeedbackBar}

        {governanceTab === 'audit' && <AuditHistoryPage />}

        {governanceTab === 'security-policy' && (
          <div className="space-y-5">
            {safetyPolicy && (
              <form
                onSubmit={handleSaveSafetyPolicy}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Sandbox &amp; Remediation Safety Policy
                  </h2>
                  <ShieldAlert className="w-4 h-4 text-rose-700" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Max Execution Timeout (ms)</label>
                    <input
                      type="number"
                      min={1000}
                      max={60000}
                      value={safetyPolicy.maxExecutionDurationMs}
                      onChange={(e) =>
                        setSafetyPolicy({ ...safetyPolicy, maxExecutionDurationMs: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Memory Limit (MB)</label>
                    <input
                      type="number"
                      min={64}
                      max={2048}
                      value={safetyPolicy.maxMemoryMb}
                      onChange={(e) => setSafetyPolicy({ ...safetyPolicy, maxMemoryMb: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Network Isolation Policy</label>
                    <select
                      value={safetyPolicy.networkPolicy}
                      onChange={(e) =>
                        setSafetyPolicy({
                          ...safetyPolicy,
                          networkPolicy: e.target.value as SafetyPolicy['networkPolicy'],
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                    >
                      <option value="isolated_no_egress">isolated_no_egress</option>
                      <option value="loopback_only">loopback_only</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={safetyPolicy.requireHumanApprovalForPatches}
                      onChange={(e) =>
                        setSafetyPolicy({ ...safetyPolicy, requireHumanApprovalForPatches: e.target.checked })
                      }
                    />
                    <span>Require human patch approval before controlled tests execute</span>
                  </label>
                  <div className="px-3 py-1.5 bg-rose-50 border border-rose-200 rounded text-rose-900 font-mono text-[11px]">
                    allowAutoProductionDeploy = false (Locked Invariant)
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded"
                >
                  Save Safety Policy
                </button>
              </form>
            )}

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Actor / Source IP</th>
                    <th className="px-4 py-3">Outcome</th>
                    <th className="px-4 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {securityEvents.map((ev) => (
                    <tr key={ev.eventId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {(ev.timestamp || '').slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-900">{ev.category}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono uppercase rounded-xs ${
                            ev.severity === 'critical' || ev.severity === 'high'
                              ? 'bg-rose-100 text-rose-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {ev.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                        {ev.actorEmail} · {ev.sourceIp}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] uppercase text-slate-800">{ev.outcome}</td>
                      <td className="px-4 py-3 text-slate-700">{ev.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {governanceTab === 'reports-profile' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <DonutChart
                title="User Role Distribution (3 Portals)"
                subtitle="Accounts provisioned per consolidated portal"
                centerLabel="Users"
                segments={[
                  { label: 'Admin', value: users.filter((u) => u.role === 'administrator').length, color: '#7c3aed' },
                  {
                    label: 'Engineering Manager',
                    value: users.filter((u) => u.role === 'engineering_manager').length,
                    color: '#059669',
                  },
                  { label: 'Engineer', value: users.filter((u) => u.role === 'engineer').length, color: '#06b6d4' },
                ]}
              />
              <DonutChart
                title="Security Event Breakdown"
                subtitle="Audited guardrails & blocked unauthorized events"
                centerLabel="Events"
                segments={[
                  { label: 'Blocked', value: securityEvents.filter((s) => s.outcome === 'blocked').length, color: '#be123c' },
                  { label: 'Audited', value: securityEvents.filter((s) => s.outcome === 'audited').length, color: '#7c3aed' },
                  { label: 'Flagged', value: securityEvents.filter((s) => s.outcome === 'flagged').length, color: '#d97706' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
                <h3 className="font-display text-sm font-bold text-slate-900">Administrator Profile</h3>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Display Name</label>
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Title</label>
                  <input
                    value={profileTitle}
                    onChange={(e) => setProfileTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
                <button type="submit" className="px-4 py-2 bg-purple-700 text-white font-semibold rounded">
                  Save Profile
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
                <h3 className="font-display text-sm font-bold text-slate-900">Demo Baseline Reset</h3>
                <p className="text-slate-600 leading-relaxed">
                  Restores ShopFlow Demo workspaces, INC-104 Payment Service API Timeout, integrations, and security guardrails to a clean baseline.
                </p>
                <button
                  onClick={() => void handleResetDemo()}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded"
                >
                  Reset Sample Workspaces
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Default: admin-overview
  const criticalCount = allIncidents.filter((i) => i.severity === 'critical').length;
  const inc104 = allIncidents.find((i) => i.incidentId === 'INC-104') || allIncidents[0];

  return (
    <div className="space-y-6">
      <FeatureBanner
        eyebrow="Platform Control Plane · 3-Portal Architecture"
        title="Platform Overview"
        subtitle="System-wide governance across tenant organizations, Engineer & Manager permissions, AI quotas, connectors, and real-time audit streams."
        gradientClass="from-zinc-950 via-purple-950 to-rose-950"
        accentBarClass="bg-amber-400"
        imageSrc="/src/assets/images/portal_admin_command_1795272299471.jpg"
        rightSlot={
          <button
            onClick={() => onNavigate('admin-users')}
            className="px-3.5 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded hover:bg-amber-300 whitespace-nowrap"
          >
            Manage Users ({users.length})
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Total Users</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {health?.totalUsers ?? users.length}
          </div>
          <div className="text-xs text-emerald-700 mt-1 font-mono">
            {health?.activeUsers ?? users.length} active accounts
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Organizations</div>
          <div className="text-2xl font-bold text-purple-800 mt-1 tabular-nums">{orgs.length}</div>
          <div className="text-xs text-slate-500 mt-1">{projects.length} isolated workspaces</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">System Availability</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {health?.systemAvailabilityPct ?? 99.96}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono">p95 {health?.apiLatencyP95Ms ?? 28} ms</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Security Events</div>
          <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{securityEvents.length}</div>
          <div className="text-xs text-slate-500 mt-1 font-mono">{criticalCount} critical incidents tracked</div>
        </div>
      </div>

      {inc104 && (
        <div className="bg-white border border-amber-300 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <div className="font-mono text-[11px] uppercase text-amber-800 font-semibold">
              Flagship Cross-Portal Demo Incident · {inc104.incidentId}
            </div>
            <div className="text-sm font-bold text-slate-950 mt-0.5">{inc104.title}</div>
            <div className="text-slate-600 mt-0.5">
              Status: <strong className="font-mono">{inc104.status}</strong> · Priority: {inc104.priority || 'P1'} · Service:{' '}
              {allServices.find((s) => s.serviceId === inc104.serviceId)?.serviceName || inc104.serviceId}
            </div>
          </div>
          <button
            onClick={() => {
              onSelectIncident?.(inc104.incidentId);
              onNavigate('incident-detail');
            }}
            className="px-3.5 py-2 bg-slate-950 text-amber-300 font-semibold rounded hover:bg-slate-800 whitespace-nowrap"
          >
            Inspect Live Incident →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <DonutChart
          title="Active Portal Users by Role"
          subtitle="Strict role separation across 3 consolidated portals"
          centerLabel="Accounts"
          segments={[
            { label: 'Admin', value: users.filter((u) => u.role === 'administrator').length, color: '#7c3aed' },
            {
              label: 'Engineering Manager',
              value: users.filter((u) => u.role === 'engineering_manager').length,
              color: '#10b981',
            },
            { label: 'Engineer', value: users.filter((u) => u.role === 'engineer').length, color: '#06b6d4' },
          ]}
        />

        <HorizontalBarChart
          title="Organization AI Investigation Consumption"
          subtitle="Used vs monthly quota limit"
          items={orgs.map((o, idx) => ({
            label: o.name,
            value: o.usedInvestigations,
            max: o.monthlyQuotaInvestigations,
            meta: `quota ${o.monthlyQuotaInvestigations}`,
            colorClass: idx === 0 ? 'bg-purple-600' : 'bg-amber-500',
          }))}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Live Cross-Portal Audit Activity</h3>
            <button onClick={() => onNavigate('admin-governance')} className="text-xs font-medium text-purple-700 underline">
              Full Audit &amp; Security →
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {auditLogs.slice(0, 6).map((entry) => (
              <div key={entry.auditId} className="py-2.5 flex items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] text-purple-800 font-semibold">{entry.action}</div>
                  <div className="text-slate-700 mt-0.5">{entry.details}</div>
                </div>
                <div className="text-right shrink-0 font-mono text-[11px] text-slate-500">
                  <div>{entry.userName}</div>
                  <div>{entry.timestamp.slice(11, 19)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Quick Governance Actions</h3>
          <button
            onClick={() => onNavigate('admin-users')}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-700" /> Manage Users &amp; Engineer Grants
            </span>
            <span>→</span>
          </button>
          <button
            onClick={() => onNavigate('admin-workspaces')}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-700" /> Organizations &amp; Workspaces
            </span>
            <span>→</span>
          </button>
          <button
            onClick={() => onNavigate('admin-integrations')}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-teal-700" /> Integrations &amp; System Health
            </span>
            <span>→</span>
          </button>
          <button
            onClick={() => onNavigate('admin-governance')}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-700" /> Security, Audit &amp; Reports
            </span>
            <span>→</span>
          </button>
          <button
            onClick={() => {
              setWorkspacesTab('billing');
              onNavigate('admin-workspaces');
            }}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-slate-700" /> Usage &amp; Quotas ({billing?.summary.totalInvestigationsUsed ?? 0})
            </span>
            <span>→</span>
          </button>
          <button
            onClick={() => {
              setIntegrationsTab('health');
              onNavigate('admin-integrations');
            }}
            className="w-full py-2 px-3 text-left text-xs font-medium border border-slate-200 rounded hover:bg-purple-50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-emerald-700" /> Runtime Health Check
            </span>
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  );
};
