import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type {
  AuditLogEntry,
  IntegrationConfig,
  ProjectMember,
  SafetyPolicy,
  UserAccount,
  UserRole,
} from '../types/incidentpilot';

export const NotificationsPage: React.FC = () => {
  const { notifications, refreshWorkspace } = useWorkspace();

  const handleMarkRead = async (id: string) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await refreshWorkspace();
  };

  const handleMarkAll = async () => {
    await apiRequest('/api/notifications/mark-all-read', { method: 'POST' });
    await refreshWorkspace();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notification Centre</h1>
          <p className="text-xs text-slate-600">In-app alerts for incidents, approvals, test failures, and recovery verification.</p>
        </div>
        <button
          onClick={() => void handleMarkAll()}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-md hover:bg-slate-50"
        >
          Mark All Read
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {notifications.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No notifications.</div>
        ) : (
          notifications.map((n) => (
            <div key={n.notificationId} className="p-4 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-mono text-[11px] text-slate-500">
                  {n.type} · {(n.createdAt || '').slice(0, 19).replace('T', ' ')} · {n.readStatus ? 'Read' : 'Unread'}
                </div>
                <div className={`mt-0.5 ${n.readStatus ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>
                  {n.message}
                </div>
              </div>
              {!n.readStatus && (
                <button
                  onClick={() => void handleMarkRead(n.notificationId)}
                  className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const IntegrationsPage: React.FC = () => {
  const { can } = useAuth();
  const { integrations, activeProjectId, refreshWorkspace } = useWorkspace();
  const [endpoints, setEndpoints] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleTest = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ integration: IntegrationConfig }>(`/api/integrations/${id}/test`, {
        method: 'POST',
      });
      await refreshWorkspace();
      setFeedback(`${res.integration.name}: ${res.integration.connectionStatus}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAndTest = async (item: IntegrationConfig) => {
    setBusyId(item.integrationId);
    setFeedback(null);
    try {
      const res = await apiRequest<{ integration: IntegrationConfig }>('/api/integrations', {
        method: 'POST',
        body: JSON.stringify({
          integrationId: item.integrationId,
          projectId: activeProjectId,
          endpointOrRepo: endpoints[item.integrationId] ?? item.endpointOrRepo ?? '',
        }),
      });
      await refreshWorkspace();
      setFeedback(`${res.integration.name}: ${res.integration.connectionStatus}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (id: string) => {
    setBusyId(id);
    await apiRequest(`/api/integrations/${id}`, { method: 'DELETE' });
    await refreshWorkspace();
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Data Sources & Integrations</h1>
        <p className="text-xs text-slate-600">
          Connection statuses are verified against real endpoints and credentials. Integrations without valid credentials report their exact disconnected state.
        </p>
      </div>

      {/* Connected Mode Setup Guide */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">Switching from Sample Mode to Connected Mode</h2>
        <p className="text-slate-600">
          1. Configure <span className="font-mono">GEMINI_API_KEY</span> in Settings &gt; Secrets for live AI root-cause reasoning.<br />
          2. Set <span className="font-mono">PROMETHEUS_URL</span>, <span className="font-mono">OTEL_EXPORTER_OTLP_ENDPOINT</span>, and read-only <span className="font-mono">GITHUB_TOKEN</span> in environment secrets or below.<br />
          3. Click <strong>Test Connection</strong> to validate connectivity. Only verified connections transition to <strong>Connected</strong>.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-slate-100 border border-slate-300 rounded text-xs font-medium text-slate-900">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {integrations.map((intg) => (
          <div key={intg.integrationId} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
            <div className="flex justify-between items-start gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{intg.name}</h3>
                <div className="text-slate-600 mt-0.5">{intg.description}</div>
              </div>
              <span
                className={`font-semibold whitespace-nowrap ${
                  intg.connectionStatus === 'connected'
                    ? 'text-emerald-700'
                    : intg.connectionStatus === 'authentication_failed' || intg.connectionStatus === 'error'
                    ? 'text-red-700'
                    : 'text-amber-700'
                }`}
              >
                {intg.connectionStatus.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="text-slate-500">
              <strong>Capabilities:</strong> {(intg.capabilities || []).join(' · ')}
            </div>
            <div className="text-slate-500">
              <strong>Required permissions:</strong> {(intg.requiredPermissions || []).join(', ')}
            </div>
            {intg.lastError && (
              <div className="p-2 bg-slate-50 border border-slate-200 rounded text-slate-700 font-mono text-[11px]">
                {intg.lastError}
              </div>
            )}

            {can('integrations:manage') && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 items-center">
                {['opentelemetry', 'prometheus', 'github', 'otel_demo'].includes(intg.provider) && (
                  <input
                    type="text"
                    value={endpoints[intg.integrationId] ?? intg.endpointOrRepo ?? ''}
                    onChange={(e) => setEndpoints({ ...endpoints, [intg.integrationId]: e.target.value })}
                    placeholder={intg.provider === 'github' ? 'owner/repo' : 'https://collector.example.com'}
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-200 rounded"
                  />
                )}
                <button
                  disabled={busyId === intg.integrationId}
                  onClick={() =>
                    ['opentelemetry', 'prometheus', 'github', 'otel_demo'].includes(intg.provider)
                      ? void handleSaveAndTest(intg)
                      : void handleTest(intg.integrationId)
                  }
                  className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium"
                >
                  {busyId === intg.integrationId ? 'Testing...' : 'Test Connection'}
                </button>
                {intg.connectionStatus === 'connected' && (
                  <button
                    onClick={() => void handleDisconnect(intg.integrationId)}
                    className="px-3 py-1.5 border border-slate-300 rounded font-medium"
                  >
                    Disconnect
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProfileTeamPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { activeProjectId } = useWorkspace();
  const [name, setName] = useState(user?.name || '');
  const [title, setTitle] = useState(user?.title || '');
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!activeProjectId) return;
    apiRequest<{ members: ProjectMember[] }>(`/api/projects/${activeProjectId}`)
      .then((r) => setMembers(r.members))
      .catch(() => undefined);
  }, [activeProjectId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    await apiRequest('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name, title }),
    });
    await refreshProfile();
    setSavedMsg('Profile updated.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">User Profile & Team Membership</h1>
        <p className="text-xs text-slate-600">Manage account details and inspect project role assignments.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">My Account</h2>
          {savedMsg && <div className="p-2 bg-emerald-50 border border-emerald-200 rounded text-emerald-800">{savedMsg}</div>}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Job Title</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Email & Role</label>
            <div className="font-mono text-slate-600">
              {user?.email} · {user?.role} · auth: {user?.authSource}
            </div>
          </div>
          <button type="submit" className="px-4 py-2 bg-slate-900 text-white rounded font-medium">
            Save Profile
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">Active Project Team ({(members || []).length})</h2>
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.userId} className="py-2 flex justify-between">
                <div>
                  <div className="font-medium text-slate-900">{m.name}</div>
                  <div className="font-mono text-slate-500">{m.email}</div>
                </div>
                <span className="capitalize font-medium text-slate-700">{(m.role || '').replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AuditHistoryPage: React.FC = () => {
  const { syncVersion } = useWorkspace();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    apiRequest<{ auditLogs: AuditLogEntry[] }>('/api/audit')
      .then((r) => setLogs(r.auditLogs))
      .catch(() => undefined);
  }, [syncVersion]);

  const filtered = logs.filter((l) =>
    `${l.userName} ${l.action} ${l.resourceId} ${l.details}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Audit History</h1>
          <p className="text-xs text-slate-600">Immutable timestamped trail of authentication, investigations, approvals, tests, and verifications.</p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter audit records..."
          className="px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Timestamp</th>
              <th className="py-2.5 px-4 font-semibold">Actor</th>
              <th className="py-2.5 px-4 font-semibold">Action</th>
              <th className="py-2.5 px-4 font-semibold">Resource</th>
              <th className="py-2.5 px-4 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((a) => (
              <tr key={a.auditId}>
                <td className="py-2 px-4 font-mono text-slate-500 whitespace-nowrap">{a.timestamp}</td>
                <td className="py-2 px-4 font-medium text-slate-900">
                  {a.userName} <span className="text-slate-500">({(a.userRole || '').replace(/_/g, ' ')})</span>
                </td>
                <td className="py-2 px-4 font-mono">{a.action}</td>
                <td className="py-2 px-4 font-mono">{a.resourceType}:{a.resourceId}</td>
                <td className="py-2 px-4 text-slate-700">{a.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const SettingsAdminPage: React.FC = () => {
  const { user, can } = useAuth();
  const { refreshWorkspace, syncVersion } = useWorkspace();
  const [policy, setPolicy] = useState<SafetyPolicy | null>(null);
  const [aiStatus, setAiStatus] = useState<{ provider: string; model: string; isConfigured: boolean } | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const settingsRes = await apiRequest<{
      safetyPolicy: SafetyPolicy;
      aiStatus: { provider: string; model: string; isConfigured: boolean };
    }>('/api/admin/settings');
    setPolicy(settingsRes.safetyPolicy);
    setAiStatus(settingsRes.aiStatus);

    if (user?.role === 'administrator' || user?.role === 'engineering_manager') {
      const usersRes = await apiRequest<{ users: UserAccount[] }>('/api/admin/users');
      setUsers(usersRes.users);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.role, syncVersion]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setError(null);
    setMsg(null);
    try {
      const res = await apiRequest<{ safetyPolicy: SafetyPolicy }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(policy),
      });
      setPolicy(res.safetyPolicy);
      setMsg('Execution safety policy saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save policy.');
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await load();
      setMsg('User role updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleResetSample = async () => {
    setError(null);
    setMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/workspace/reset-sample', {
        method: 'POST',
      });
      await refreshWorkspace();
      setMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Application & Administrator Settings</h1>
          <p className="text-xs text-slate-600">AI configuration status, sandbox execution safety limits, user roles, and sample workspace controls.</p>
        </div>
        {(user?.role === 'administrator' || user?.role === 'engineering_manager') && (
          <button
            onClick={() => void handleResetSample()}
            className="px-3.5 py-2 text-xs font-medium border border-amber-400 bg-amber-50 text-amber-900 rounded-md hover:bg-amber-100"
          >
            Reset Sample Workspace
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}
      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI Provider Status */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">AI Provider Configuration</h2>
          <div>Provider: <strong className="font-mono">{aiStatus?.provider || 'gemini'}</strong></div>
          <div>Model: <strong className="font-mono">{aiStatus?.model || 'gemini-4-hydrogen'}</strong></div>
          <div>
            Server Secret Status:{' '}
            <strong className={aiStatus?.isConfigured ? 'text-emerald-700' : 'text-amber-700'}>
              {aiStatus?.isConfigured ? 'Configured (GEMINI_API_KEY present server-side)' : 'Missing (set GEMINI_API_KEY in Settings > Secrets)'}
            </strong>
          </div>
          <p className="text-slate-500 pt-1">
            AI credentials are managed strictly via server-side environment secrets and are never exposed in browser code.
          </p>
        </div>

        {/* Execution Safety Policy */}
        {policy && (
          <form onSubmit={handleSavePolicy} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Execution Safety Policy</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Max Execution Timeout (ms)</label>
                <input
                  type="number"
                  min={1000}
                  max={60000}
                  disabled={!can('platform:admin')}
                  value={policy.maxExecutionDurationMs}
                  onChange={(e) => setPolicy({ ...policy, maxExecutionDurationMs: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Memory Cap (MB)</label>
                <input
                  type="number"
                  min={64}
                  max={2048}
                  disabled={!can('platform:admin')}
                  value={policy.maxMemoryMb}
                  onChange={(e) => setPolicy({ ...policy, maxMemoryMb: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Network Policy</label>
                <select
                  disabled={!can('platform:admin')}
                  value={policy.networkPolicy}
                  onChange={(e) => setPolicy({ ...policy, networkPolicy: e.target.value as SafetyPolicy['networkPolicy'] })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded disabled:bg-slate-50"
                >
                  <option value="isolated_no_egress">Isolated (No Egress)</option>
                  <option value="loopback_only">Loopback Only</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Max Investigations / Hr</label>
                <input
                  type="number"
                  min={1}
                  disabled={!can('platform:admin')}
                  value={policy.maxInvestigationsPerHour}
                  onChange={(e) => setPolicy({ ...policy, maxInvestigationsPerHour: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-50"
                />
              </div>
            </div>
            <div className="text-slate-600">
              Auto-deploy to production: <strong>Disabled (Hard Policy)</strong> · Allowed commands:{' '}
              <span className="font-mono">{(policy?.allowedCommands || []).join(', ')}</span>
            </div>
            {can('platform:admin') && (
              <button type="submit" className="px-4 py-1.5 bg-slate-900 text-white rounded font-medium">
                Save Safety Policy
              </button>
            )}
          </form>
        )}
      </div>

      {/* Administrator User & Role Management */}
      {can('users:manage') && (users || []).length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Platform User & Role Management</h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">User</th>
                <th className="py-2.5 px-4 font-semibold">Email</th>
                <th className="py-2.5 px-4 font-semibold">Auth Source</th>
                <th className="py-2.5 px-4 font-semibold">Assigned Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.userId}>
                  <td className="py-2 px-4 font-medium text-slate-900">{u.name}</td>
                  <td className="py-2 px-4 font-mono text-slate-600">{u.email}</td>
                  <td className="py-2 px-4">{u.authSource}</td>
                  <td className="py-2 px-4">
                    <select
                      value={u.role}
                      onChange={(e) => void handleRoleChange(u.userId, e.target.value as UserRole)}
                      className="border border-slate-200 rounded px-2 py-1"
                    >
                      <option value="administrator">Administrator</option>
                      <option value="engineering_manager">Engineering Manager</option>
                      <option value="engineer">Engineer</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
