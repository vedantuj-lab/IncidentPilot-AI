import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import { syncProjectToFirestore } from '../lib/firebase';
import type { AppRoute } from '../components/Layout';
import type {
  EnvironmentType,
  Incident,
  Project,
  ProjectInvitation,
  ProjectMember,
  Service,
  ServiceDependency,
  ServiceHealthStatus,
  ServiceType,
  UserRole,
} from '../types/incidentpilot';

export const ProjectsPage: React.FC<{
  onNavigate: (route: AppRoute) => void;
  onSelectProject: (projectId: string) => void;
}> = ({ onNavigate, onSelectProject }) => {
  const { can } = useAuth();
  const { projects, setActiveProjectId, refreshWorkspace } = useWorkspace();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: Project }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          projectName: name,
          description,
          environments: ['production', 'staging', 'sandbox'],
        }),
      });
      syncProjectToFirestore(res.project).catch(() => undefined);
      await refreshWorkspace();
      setActiveProjectId(res.project.projectId);
      setShowCreate(false);
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (project: Project) => {
    setError(null);
    try {
      await apiRequest(`/api/projects/${project.projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: project.status === 'active' ? 'archived' : 'active',
        }),
      });
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update project status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Projects</h1>
          <p className="text-xs text-slate-600">Isolated engineering workspaces containing services, telemetry integrations, and incident investigations.</p>
        </div>
        {can('projects:create') && (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
          >
            {showCreate ? 'Cancel' : 'New Project'}
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Create Project</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Core Billing Platform"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
          >
            {saving ? 'Creating...' : 'Create Project'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {projects.map((p) => (
          <div key={p.projectId} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs text-slate-500 font-mono">
                {p.projectId} · {p.status} · {p.isSampleData ? 'SAMPLE DATA' : 'WORKSPACE'}
              </div>
              <h3 className="mt-1 text-base font-semibold text-slate-900">{p.projectName}</h3>
              <p className="mt-1.5 text-xs text-slate-600">{p.description || 'No description provided.'}</p>
              <div className="mt-3 text-xs text-slate-500">
                Environments: {(p.environments || []).join(', ')}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                onClick={() => {
                  setActiveProjectId(p.projectId);
                  onSelectProject(p.projectId);
                  onNavigate('project-detail');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
              >
                Open Project
              </button>
              {can('projects:manage') && (
                <button
                  onClick={() => void handleArchiveToggle(p)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
                >
                  {p.status === 'active' ? 'Archive' : 'Restore'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProjectDetailPage: React.FC<{
  projectId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ projectId, onNavigate }) => {
  const { can } = useAuth();
  const { activeProjectId, refreshWorkspace, syncVersion } = useWorkspace();
  const targetId = projectId || activeProjectId;
  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [invitations, setInvitations] = useState<ProjectInvitation[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('engineer');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!targetId) return;
    try {
      const res = await apiRequest<{
        project: Project;
        members: ProjectMember[];
        invitations: ProjectInvitation[];
        incidents: Incident[];
      }>(`/api/projects/${targetId}`);
      setProject(res.project);
      setEditName(res.project.projectName);
      setEditDesc(res.project.description);
      setMembers(res.members);
      setInvitations(res.invitations);
      setIncidents(res.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project details.');
    }
  };

  useEffect(() => {
    void load();
  }, [targetId, syncVersion]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await apiRequest(`/api/projects/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ projectName: editName, description: editDesc }),
      });
      await refreshWorkspace();
      await load();
      setMsg('Project details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update project.');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await apiRequest(`/api/projects/${targetId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      setInviteEmail('');
      await load();
      setMsg('Team invitation recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation.');
    }
  };

  if (!project) return <div className="text-sm text-slate-600 p-4">Loading project details...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{project.projectName}</h1>
          <p className="text-xs text-slate-500 font-mono">{project.projectId} · Owner: {project.ownerId}</p>
        </div>
        <button onClick={() => onNavigate('services')} className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md">
          Manage Services
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}
      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Project Configuration</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project Name</label>
            <input
              type="text"
              value={editName}
              disabled={!can('projects:manage')}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={editDesc}
              disabled={!can('projects:manage')}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md disabled:bg-slate-50"
            />
          </div>
          {can('projects:manage') && (
            <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
              Save Project Settings
            </button>
          )}
        </form>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Team Members ({(members || []).length})</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {members.map((m) => (
              <div key={m.userId} className="py-2 flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-900">{m.name}</div>
                  <div className="text-slate-500 font-mono">{m.email}</div>
                </div>
                <span className="font-medium text-slate-700 capitalize">{(m.role || '').replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>

          {can('projects:manage') && (
            <form onSubmit={handleInvite} className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                className="px-2 py-1.5 text-xs border border-slate-200 rounded-md"
              >
                <option value="engineer">Engineer</option>
                <option value="engineering_manager">Engineering Manager</option>
                <option value="administrator">Administrator</option>
              </select>
              <button type="submit" className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md">
                Invite
              </button>
            </form>
          )}

          {(invitations || []).length > 0 && (
            <div className="text-xs text-slate-600 pt-2">
              Pending invitations: {invitations.map((i) => `${i.email} (${i.role})`).join(', ')}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Project Incidents ({(incidents || []).length})</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {incidents.map((inc) => (
            <div key={inc.incidentId} className="py-2 flex justify-between">
              <span className="font-medium text-slate-900">{inc.incidentId} — {inc.title}</span>
              <span className="text-slate-600">{(inc.status || '').replace(/_/g, ' ')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ServicesPage: React.FC<{
  onNavigate: (route: AppRoute) => void;
  onSelectService: (serviceId: string) => void;
}> = ({ onNavigate, onSelectService }) => {
  const { can } = useAuth();
  const { activeProjectId, services, refreshWorkspace } = useWorkspace();
  const [showAdd, setShowAdd] = useState(false);
  const [serviceName, setServiceName] = useState('');
  const [description, setDescription] = useState('');
  const [serviceType, setServiceType] = useState<ServiceType>('backend_api');
  const [environment, setEnvironment] = useState<EnvironmentType>('staging');
  const [repositoryRef, setRepositoryRef] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/projects/${activeProjectId}/services`, {
        method: 'POST',
        body: JSON.stringify({ serviceName, description, serviceType, environment, repositoryRef }),
      });
      await refreshWorkspace();
      setShowAdd(false);
      setServiceName('');
      setDescription('');
      setRepositoryRef('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register service.');
    }
  };

  const handleToggleDisable = async (svc: Service) => {
    const nextHealth: ServiceHealthStatus = svc.healthStatus === 'disabled' ? 'healthy' : 'disabled';
    await apiRequest(`/api/services/${svc.serviceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ healthStatus: nextHealth }),
    });
    await refreshWorkspace();
  };

  const handleDelete = async (serviceId: string) => {
    await apiRequest(`/api/services/${serviceId}`, { method: 'DELETE' });
    await refreshWorkspace();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Service Registry</h1>
          <p className="text-xs text-slate-600">Registered services, environments, monitoring states, and repository references.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('dependencies')}
            className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md hover:bg-slate-50"
          >
            Dependency Map
          </button>
          {can('services:register') && (
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
            >
              {showAdd ? 'Cancel' : 'Register Service'}
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {showAdd && (
        <form onSubmit={handleRegister} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Name</label>
            <input
              type="text"
              required
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="Inventory Service"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Type</label>
            <select
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value as ServiceType)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            >
              <option value="frontend">Frontend</option>
              <option value="api_gateway">API Gateway</option>
              <option value="backend_api">Backend API</option>
              <option value="auth_service">Authentication Service</option>
              <option value="payment_service">Payment Service</option>
              <option value="database">Database</option>
              <option value="queue_messaging">Queue / Messaging</option>
              <option value="microservice">Microservice</option>
              <option value="external_dependency">External Dependency</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Environment</label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="sandbox">Sandbox</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Repository Reference</label>
            <input
              type="text"
              value={repositoryRef}
              onChange={(e) => setRepositoryRef(e.target.value)}
              placeholder="org/repo-name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div className="md:col-span-2">
            <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
              Register Service
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Service</th>
              <th className="py-2.5 px-4 font-semibold">Type</th>
              <th className="py-2.5 px-4 font-semibold">Environment</th>
              <th className="py-2.5 px-4 font-semibold">Health Status</th>
              <th className="py-2.5 px-4 font-semibold">Repository</th>
              <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {services.map((svc) => (
              <tr key={svc.serviceId} className="hover:bg-slate-50">
                <td className="py-2.5 px-4">
                  <div className="font-semibold text-slate-900">{svc.serviceName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{svc.serviceId}</div>
                </td>
                <td className="py-2.5 px-4">{(svc.serviceType || '').replace(/_/g, ' ')}</td>
                <td className="py-2.5 px-4 capitalize">{svc.environment}</td>
                <td className="py-2.5 px-4 font-medium">
                  <span
                    className={
                      svc.healthStatus === 'healthy'
                        ? 'text-emerald-700'
                        : svc.healthStatus === 'unavailable'
                        ? 'text-red-700'
                        : svc.healthStatus === 'degraded'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                    }
                  >
                    {(svc.healthStatus || '').replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="py-2.5 px-4 font-mono text-slate-600">{svc.repositoryRef || '—'}</td>
                <td className="py-2.5 px-4 text-right space-x-2">
                  <button
                    onClick={() => {
                      onSelectService(svc.serviceId);
                      onNavigate('service-detail');
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100"
                  >
                    Inspect
                  </button>
                  {can('services:manage') && (
                    <>
                      <button
                        onClick={() => void handleToggleDisable(svc)}
                        className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100"
                      >
                        {svc.healthStatus === 'disabled' ? 'Enable' : 'Disable'}
                      </button>
                      <button
                        onClick={() => void handleDelete(svc.serviceId)}
                        className="px-2.5 py-1 border border-red-200 text-red-700 rounded hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ServiceDetailPage: React.FC<{
  serviceId: string;
  onNavigate: (route: AppRoute) => void;
  onSelectIncident: (incidentId: string) => void;
}> = ({ serviceId, onNavigate, onSelectIncident }) => {
  const { syncVersion } = useWorkspace();
  const [data, setData] = useState<{
    service: Service;
    incidents: Incident[];
    dependencies: ServiceDependency[];
  } | null>(null);

  useEffect(() => {
    if (!serviceId) return;
    apiRequest<{ service: Service; incidents: Incident[]; dependencies: ServiceDependency[] }>(
      `/api/services/${serviceId}`
    )
      .then(setData)
      .catch(() => undefined);
  }, [serviceId, syncVersion]);

  if (!data) return <div className="text-sm text-slate-600 p-4">Select a service from the registry to inspect details.</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{data.service.serviceName}</h1>
          <p className="text-xs text-slate-500 font-mono">
            {data.service.serviceId} · {data.service.serviceType} · {data.service.environment}
          </p>
        </div>
        <button onClick={() => onNavigate('services')} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md">
          Back to Services
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Health Status</div>
          <div className="mt-1 font-semibold text-slate-900">{data.service.healthStatus}</div>
        </div>
        <div>
          <div className="text-slate-500">Repository</div>
          <div className="mt-1 font-mono text-slate-900">{data.service.repositoryRef || 'Not configured'}</div>
        </div>
        <div>
          <div className="text-slate-500">Telemetry Monitoring</div>
          <div className="mt-1 font-semibold text-slate-900">{data.service.monitoringEnabled ? 'Enabled' : 'Disabled'}</div>
        </div>
        <div>
          <div className="text-slate-500">Last Observed</div>
          <div className="mt-1 font-mono text-slate-900">{(data.service.lastObservedAt || '').slice(0, 19).replace('T', ' ')}</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Associated Incidents ({(data.incidents || []).length})</h2>
        {(data.incidents || []).length === 0 ? (
          <p className="text-xs text-slate-500">No incidents associated with this service.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {data.incidents.map((inc) => (
              <div key={inc.incidentId} className="py-2 flex items-center justify-between">
                <span>
                  <strong className="font-mono">{inc.incidentId}</strong> — {inc.title} ({(inc.status || '').replace(/_/g, ' ')})
                </span>
                <button
                  onClick={() => {
                    onSelectIncident(inc.incidentId);
                    onNavigate('incident-detail');
                  }}
                  className="px-2.5 py-1 border border-slate-300 rounded"
                >
                  Open
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const DependencyMapPage: React.FC<{
  onNavigate: (route: AppRoute) => void;
  onSelectService: (serviceId: string) => void;
}> = ({ onNavigate, onSelectService }) => {
  const { can } = useAuth();
  const { activeProjectId, services, dependencies, incidents, refreshWorkspace } = useWorkspace();
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [relType, setRelType] = useState<'http_sync' | 'grpc' | 'sql_query' | 'async_queue' | 'auth_token'>('http_sync');

  const getService = (id: string) => services.find((s) => s.serviceId === id);

  const handleAddDep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId) return;
    await apiRequest(`/api/projects/${activeProjectId}/dependencies`, {
      method: 'POST',
      body: JSON.stringify({ sourceServiceId: sourceId, targetServiceId: targetId, relationshipType: relType }),
    });
    await refreshWorkspace();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Service Dependency Map</h1>
        <p className="text-xs text-slate-600">
          Configured service topology showing upstream/downstream request paths and degraded or failed components.
        </p>
      </div>

      {/* Node Topology Grid */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Registered Services & Active Incident Health</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {services.map((svc) => {
            const activeCount = incidents.filter(
              (i) => i.serviceId === svc.serviceId && i.status !== 'resolved_and_verified'
            ).length;
            const borderClass =
              svc.healthStatus === 'unavailable'
                ? 'border-red-300 bg-red-50/40'
                : svc.healthStatus === 'degraded'
                ? 'border-amber-300 bg-amber-50/40'
                : 'border-slate-200 bg-white';
            return (
              <button
                key={svc.serviceId}
                onClick={() => {
                  onSelectService(svc.serviceId);
                  onNavigate('service-detail');
                }}
                className={`text-left border rounded-lg p-3.5 hover:bg-slate-50 transition-colors ${borderClass}`}
              >
                <div className="text-xs font-mono text-slate-500">{(svc.serviceType || '').replace(/_/g, ' ')}</div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900">{svc.serviceName}</div>
                <div className="mt-2 text-xs text-slate-600">
                  Health: <strong className="capitalize">{(svc.healthStatus || '').replace(/_/g, ' ')}</strong> · Active incidents: <strong className="font-mono">{activeCount}</strong>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Directed Dependency Edges */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Configured Request Paths ({(dependencies || []).length})
        </h2>
        <div className="divide-y divide-slate-100 text-xs">
          {dependencies.map((dep) => {
            const src = getService(dep.sourceServiceId);
            const tgt = getService(dep.targetServiceId);
            return (
              <div key={dep.dependencyId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{src?.serviceName || dep.sourceServiceId}</span>
                  <span className="font-mono text-slate-400">→ [{dep.relationshipType}] →</span>
                  <span className="font-semibold text-slate-900">{tgt?.serviceName || dep.targetServiceId}</span>
                </div>
                <span className="text-slate-600">
                  Target health: <strong>{(tgt?.healthStatus || '').replace(/_/g, ' ') || 'unknown'}</strong>
                </span>
              </div>
            );
          })}
        </div>

        {can('services:manage') && services.length >= 2 && (
          <form onSubmit={handleAddDep} className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap gap-2 items-center text-xs">
            <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} required className="border border-slate-200 rounded px-2.5 py-1.5">
              <option value="">Upstream Service</option>
              {services.map((s) => <option key={s.serviceId} value={s.serviceId}>{s.serviceName}</option>)}
            </select>
            <span>→</span>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} required className="border border-slate-200 rounded px-2.5 py-1.5">
              <option value="">Downstream Dependency</option>
              {services.map((s) => <option key={s.serviceId} value={s.serviceId}>{s.serviceName}</option>)}
            </select>
            <select value={relType} onChange={(e) => setRelType(e.target.value as typeof relType)} className="border border-slate-200 rounded px-2.5 py-1.5">
              <option value="http_sync">HTTP Sync</option>
              <option value="grpc">gRPC</option>
              <option value="sql_query">SQL Query</option>
              <option value="async_queue">Async Queue</option>
              <option value="auth_token">Auth Token</option>
            </select>
            <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium">
              Add Dependency
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
