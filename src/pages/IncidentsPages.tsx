import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import { syncIncidentToFirestore } from '../lib/firebase';
import type { AppRoute } from '../components/Layout';
import type {
  EnvironmentType,
  Incident,
  IncidentComment,
  IncidentSeverity,
  IncidentStatus,
  Project,
  Service,
  UserAccount,
} from '../types/incidentpilot';

export const IncidentsPage: React.FC<{
  onNavigate: (route: AppRoute) => void;
  onSelectIncident: (incidentId: string) => void;
}> = ({ onNavigate, onSelectIncident }) => {
  const { can } = useAuth();
  const { activeProjectId, incidents, services, refreshWorkspace } = useWorkspace();

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [environment, setEnvironment] = useState<EnvironmentType>('staging');
  const [scenarioId, setScenarioId] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Search, filter, sort, pagination
  const [search, setSearch] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterService, setFilterService] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'severity'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Incident comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);

  useEffect(() => {
    const svcList = services || [];
    if (!serviceId && svcList.length > 0) {
      setServiceId(svcList[0].serviceId);
    }
  }, [services, serviceId]);

  const severityOrder: Record<IncidentSeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    informational: 4,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents
      .filter((i) => {
        if (filterSeverity !== 'all' && i.severity !== filterSeverity) return false;
        if (filterStatus !== 'all' && i.status !== filterStatus) return false;
        if (filterService !== 'all' && i.serviceId !== filterService) return false;
        if (q && !`${i.incidentId} ${i.title} ${i.description}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'severity') return severityOrder[a.severity] - severityOrder[b.severity];
        return b.detectedAt.localeCompare(a.detectedAt);
      });
  }, [incidents, search, filterSeverity, filterStatus, filterService, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ incident: Incident }>('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          projectId: activeProjectId,
          serviceId: serviceId || services[0]?.serviceId,
          title,
          description,
          severity,
          environment,
          scenarioId: scenarioId || undefined,
        }),
      });
      syncIncidentToFirestore(res.incident).catch(() => undefined);
      await refreshWorkspace();
      setShowCreate(false);
      setTitle('');
      setDescription('');
      onSelectIncident(res.incident.incidentId);
      onNavigate('incident-detail');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create incident.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 2 ? [...prev, id] : [prev[1], id]
    );
  };

  const compared = compareIds.map((id) => incidents.find((i) => i.incidentId === id)).filter(Boolean) as Incident[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Incidents & History</h1>
          <p className="text-xs text-slate-600">
            Track active incidents, review historical investigations, and compare incident characteristics.
          </p>
        </div>
        {can('incidents:create') && (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
          >
            {showCreate ? 'Cancel' : 'Create Incident'}
          </button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Report New Incident</h2>
          {createError && <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800">{createError}</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Checkout API returning 502 errors on PaymentService"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Affected Service</label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              >
                {services.map((s) => (
                  <option key={s.serviceId} value={s.serviceId}>{s.serviceName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="informational">Informational</option>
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
                <option value="development">Development</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Link Reproduction Scenario (Optional)</label>
              <select
                value={scenarioId}
                onChange={(e) => setScenarioId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              >
                <option value="">None (Live / Custom)</option>
                <option value="INC-104">INC-104 — Payment Service API Timeout</option>
                <option value="INC-001">INC-001 — API Timeout</option>
                <option value="INC-002">INC-002 — DB Connection Pool Exhaustion</option>
                <option value="INC-003">INC-003 — Memory Leak</option>
                <option value="INC-004">INC-004 — High CPU Usage</option>
                <option value="INC-005">INC-005 — Payment Failure</option>
                <option value="INC-006">INC-006 — Kafka Consumer Lag</option>
                <option value="INC-007">INC-007 — Deployment Regression</option>
                <option value="INC-008">INC-008 — Configuration Error</option>
                <option value="INC-009">INC-009 — Redis Cache Stampede</option>
                <option value="INC-010">INC-010 — Container Crash &amp; OOMKill</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Symptoms & Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe observed symptoms, affected endpoints, and error messages..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
          >
            {submitting ? 'Creating...' : 'Save Incident'}
          </button>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap gap-2 items-center text-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search incident ID, title, or symptoms..."
          className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-200 rounded-md"
        />
        <select value={filterService} onChange={(e) => setFilterService(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="all">All Services</option>
          {services.map((s) => <option key={s.serviceId} value={s.serviceId}>{s.serviceName}</option>)}
        </select>
        <select value={filterSeverity} onChange={(e) => setFilterSeverity(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="all">All Statuses</option>
          <option value="new">New</option>
          <option value="investigating">Investigating</option>
          <option value="root_cause_identified">Root Cause Identified</option>
          <option value="awaiting_approval">Awaiting Approval</option>
          <option value="partially_recovered">Partially Recovered</option>
          <option value="resolved_and_verified">Resolved & Verified</option>
          <option value="inconclusive">Inconclusive</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'newest' | 'severity')} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="newest">Sort: Newest</option>
          <option value="severity">Sort: Severity</option>
        </select>
      </div>

      {/* Side-by-side Incident Comparison */}
      {compared.length === 2 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Incident Comparison</h3>
            <button onClick={() => setCompareIds([])} className="text-xs text-slate-600 underline">
              Clear Comparison
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {compared.map((c) => (
              <div key={c.incidentId} className="border border-slate-200 rounded p-3 space-y-1">
                <div className="font-mono font-semibold text-slate-900">{c.incidentId}</div>
                <div className="font-medium">{c.title}</div>
                <div className="text-slate-600">Severity: {c.severity} · Status: {(c.status || '').replace(/_/g, ' ')}</div>
                <div className="text-slate-600">Environment: {c.environment} · Detected: {c.detectedAt}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incidents Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Compare</th>
              <th className="py-2.5 px-4 font-semibold">ID</th>
              <th className="py-2.5 px-4 font-semibold">Title</th>
              <th className="py-2.5 px-4 font-semibold">Severity</th>
              <th className="py-2.5 px-4 font-semibold">Status</th>
              <th className="py-2.5 px-4 font-semibold">Detected</th>
              <th className="py-2.5 px-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginated.map((inc) => (
              <tr key={inc.incidentId} className="hover:bg-slate-50">
                <td className="py-2.5 px-4">
                  <input
                    type="checkbox"
                    checked={compareIds.includes(inc.incidentId)}
                    onChange={() => toggleCompare(inc.incidentId)}
                    aria-label={`Compare ${inc.incidentId}`}
                  />
                </td>
                <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{inc.incidentId}</td>
                <td className="py-2.5 px-4">
                  <div className="font-medium text-slate-900">{inc.title}</div>
                  <div className="text-[11px] text-slate-500">{inc.source}</div>
                </td>
                <td className="py-2.5 px-4 capitalize font-medium">{inc.severity}</td>
                <td className="py-2.5 px-4">{(inc.status || '').replace(/_/g, ' ')}</td>
                <td className="py-2.5 px-4 font-mono text-slate-600">{(inc.detectedAt || '').slice(0, 16).replace('T', ' ')}</td>
                <td className="py-2.5 px-4 text-right">
                  <button
                    onClick={() => {
                      onSelectIncident(inc.incidentId);
                      onNavigate('incident-detail');
                    }}
                    className="px-3 py-1 border border-slate-300 rounded hover:bg-slate-100 font-medium"
                  >
                    Investigate
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination */}
        <div className="p-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing {paginated.length} of {filtered.length} incidents (Page {page} of {totalPages})
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const IncidentDetailPage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { refreshWorkspace, syncVersion } = useWorkspace();
  const [data, setData] = useState<{
    incident: Incident;
    service?: Service;
    project?: Project;
    comments: IncidentComment[];
  } | null>(null);
  const [teamUsers, setTeamUsers] = useState<UserAccount[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    if (!incidentId) return;
    try {
      const res = await apiRequest<{
        incident: Incident;
        service?: Service;
        project?: Project;
        comments: IncidentComment[];
      }>(`/api/incidents/${incidentId}`);
      setData(res);
    } catch {
      // Handled gracefully below
    }
  };

  useEffect(() => {
    void load();
    if (can('incidents:assign')) {
      apiRequest<{ users: UserAccount[] }>('/api/admin/users')
        .then((r) => setTeamUsers(r.users))
        .catch(() => undefined);
    }
  }, [incidentId, syncVersion]);

  const handleUpdateField = async (patch: Partial<{ severity: IncidentSeverity; status: IncidentStatus }>) => {
    setStatusError(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/api/incidents/${incidentId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await load();
      await refreshWorkspace();
      setStatusMsg('Incident updated.');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Update rejected.');
    }
  };

  const handleAssign = async (assignedUserId: string) => {
    setStatusError(null);
    try {
      await apiRequest(`/api/incidents/${incidentId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ assignedUserId }),
      });
      await load();
      setStatusMsg('Incident owner assigned.');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to assign owner.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    await apiRequest(`/api/incidents/${incidentId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody }),
    });
    setCommentBody('');
    await load();
  };

  if (!data) return <div className="text-sm text-slate-600 p-4">Select an incident to inspect details.</div>;
  const { incident, service, project, comments } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-slate-500">
            {incident.incidentId} · {project?.projectName} · {incident.isSampleData ? 'SAMPLE DATA' : 'LIVE WORKSPACE'}
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{incident.title}</h1>
          <p className="mt-1 text-xs text-slate-600 max-w-3xl">{incident.description}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('investigation')}
            className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
          >
            Open AI Investigation
          </button>
          <button
            onClick={() => onNavigate('reports')}
            className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md hover:bg-slate-50"
          >
            View Full Report
          </button>
        </div>
      </div>

      {statusError && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{statusError}</div>}
      {statusMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">{statusMsg}</div>}

      {/* Metadata & Validated Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Affected Service</div>
          <div className="mt-1 font-semibold text-slate-900">{service?.serviceName || incident.serviceId}</div>
          <div className="text-slate-500 capitalize">Env: {incident.environment}</div>
        </div>
        <div>
          <div className="text-slate-500">Severity</div>
          {can('incidents:edit') ? (
            <select
              value={incident.severity}
              onChange={(e) => void handleUpdateField({ severity: e.target.value as IncidentSeverity })}
              className="mt-1 w-full border border-slate-200 rounded px-2 py-1"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="informational">Informational</option>
            </select>
          ) : (
            <div className="mt-1 font-semibold capitalize">{incident.severity}</div>
          )}
        </div>
        <div>
          <div className="text-slate-500">Validated Status</div>
          {can('incidents:edit') ? (
            <select
              value={incident.status}
              onChange={(e) => void handleUpdateField({ status: e.target.value as IncidentStatus })}
              className="mt-1 w-full border border-slate-200 rounded px-2 py-1"
            >
              <option value="new">New</option>
              <option value="investigating">Investigating</option>
              <option value="evidence_collection">Evidence Collection</option>
              <option value="root_cause_identified">Root Cause Identified</option>
              <option value="reproduction_in_progress">Reproduction In Progress</option>
              <option value="remediation_proposed">Remediation Proposed</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="testing">Testing</option>
              <option value="recovery_verification">Recovery Verification</option>
              <option value="resolved_and_verified">Resolved & Verified (requires check)</option>
              <option value="partially_recovered">Partially Recovered</option>
              <option value="recovery_failed">Recovery Failed</option>
              <option value="regression_detected">Regression Detected</option>
              <option value="inconclusive">Inconclusive</option>
            </select>
          ) : (
            <div className="mt-1 font-semibold">{(incident.status || '').replace(/_/g, ' ')}</div>
          )}
        </div>
        <div>
          <div className="text-slate-500">Assigned Engineer</div>
          {can('incidents:assign') && teamUsers.length > 0 ? (
            <select
              value={incident.assignedUserId || ''}
              onChange={(e) => void handleAssign(e.target.value)}
              className="mt-1 w-full border border-slate-200 rounded px-2 py-1"
            >
              {teamUsers.map((u) => (
                <option key={u.userId} value={u.userId}>{u.name} ({(u.role || '').replace(/_/g, ' ')})</option>
              ))}
            </select>
          ) : (
            <div className="mt-1 font-mono">{incident.assignedUserId || 'Unassigned'}</div>
          )}
        </div>
      </div>

      {/* Workflow Navigation Tiles */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Investigation & Recovery Workflow</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          {[
            { route: 'logs' as AppRoute, label: '1. Log Explorer' },
            { route: 'metrics' as AppRoute, label: '2. Metrics Explorer' },
            { route: 'traces' as AppRoute, label: '3. Trace Waterfall' },
            { route: 'deployments' as AppRoute, label: '4. Deployment History' },
            { route: 'hypotheses' as AppRoute, label: '5. Root-Cause Hypotheses' },
            { route: 'reproduction' as AppRoute, label: '6. Failure Reproduction' },
            { route: 'remediation' as AppRoute, label: '7. Remediation & Patch' },
            { route: 'testing' as AppRoute, label: '8. Controlled Tests' },
            { route: 'verification' as AppRoute, label: '9. Recovery Verification' },
            { route: 'timeline' as AppRoute, label: '10. Incident Timeline' },
          ].map((step) => (
            <button
              key={step.route}
              onClick={() => onNavigate(step.route)}
              className="px-3 py-2 text-left font-medium border border-slate-200 rounded-md hover:bg-slate-50 text-slate-900"
            >
              {step.label}
            </button>
          ))}
        </div>
      </div>

      {/* Engineer Comments */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Engineering Notes & Comments ({comments.length})</h2>
        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.commentId} className="border border-slate-100 bg-slate-50 rounded p-3 text-xs">
              <div className="flex justify-between text-slate-500 mb-1">
                <strong className="text-slate-900">{c.authorName} ({(c.authorRole || '').replace(/_/g, ' ')})</strong>
                <span className="font-mono">{(c.createdAt || '').slice(0, 19).replace('T', ' ')}</span>
              </div>
              <p className="text-slate-700">{c.body}</p>
            </div>
          ))}
        </div>
        <form onSubmit={handleAddComment} className="flex gap-2">
          <input
            type="text"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Add investigation note or handoff comment..."
            className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-md"
          />
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
            Post Note
          </button>
        </form>
      </div>
    </div>
  );
};
