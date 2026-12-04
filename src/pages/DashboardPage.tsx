import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type { AuditLogEntry, IncidentSeverity, IncidentStatus } from '../types/incidentpilot';
import type { AppRoute } from '../components/Layout';

interface DashboardSummaryResponse {
  incidentOverview: {
    totalIncidents: number;
    openIncidents: number;
    investigationsRunning: number;
    resolvedVerified: number;
    partiallyRecovered: number;
    failedOrInconclusive: number;
    criticalIncidents: number;
  };
  operationalMetrics: {
    avgInvestigationDurationMs: number;
    rootCauseIdentificationRatePct: number;
    reproductionSuccessRatePct: number;
    patchTestPassRatePct: number;
    recoveryVerificationRatePct: number;
    currentServiceAvailabilityPct: number;
  };
  serviceHealth: {
    healthy: number;
    degraded: number;
    unavailable: number;
    insufficientTelemetry: number;
    withActiveIncidents: number;
  };
  recentActivity: AuditLogEntry[];
  hasSampleData: boolean;
}

export const DashboardPage: React.FC<{
  onNavigate: (route: AppRoute) => void;
  onSelectIncident: (incidentId: string) => void;
}> = ({ onNavigate, onSelectIncident }) => {
  const { user, can } = useAuth();
  const { projects, services, incidents, activeProjectId } = useWorkspace();
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dashboard Filters
  const [filterProject, setFilterProject] = useState<string>('all');
  const [filterService, setFilterService] = useState<string>('all');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterOwner, setFilterOwner] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardSummaryResponse>('/api/dashboard/summary')
      .then((res) => {
        if (active) {
          setSummary(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeProjectId, (incidents || []).length]);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (filterProject !== 'all' && inc.projectId !== filterProject) return false;
      if (filterService !== 'all' && inc.serviceId !== filterService) return false;
      if (filterSeverity !== 'all' && inc.severity !== (filterSeverity as IncidentSeverity)) return false;
      if (filterStatus !== 'all' && inc.status !== (filterStatus as IncidentStatus)) return false;
      if (filterOwner !== 'all' && inc.assignedUserId !== filterOwner) return false;
      if (dateFrom && inc.detectedAt < dateFrom) return false;
      return true;
    });
  }, [incidents, filterProject, filterService, filterSeverity, filterStatus, filterOwner, dateFrom]);

  const uniqueOwners = Array.from(new Set(incidents.map((i) => i.assignedUserId).filter(Boolean))) as string[];

  if (loading && !summary) {
    return <div className="text-sm text-slate-600 p-6">Loading operational dashboard...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Operational Dashboard</h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Role view: <span className="font-medium text-slate-900">{(user?.role || '').replace(/_/g, ' ')}</span> · Values computed strictly from persisted incident, reproduction, test, and verification records.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {can('incidents:create') && (
            <button
              onClick={() => onNavigate('incidents')}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              Report New Incident
            </button>
          )}
          {can('remediation:approve') && (
            <button
              onClick={() => onNavigate('remediation')}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-900 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Pending Approvals
            </button>
          )}
          {can('integrations:manage') && (
            <button
              onClick={() => onNavigate('integrations')}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-900 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Telemetry Sources
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Incident Overview KPI Strip */}
      {summary && (
        <>
          <section>
            <h2 className="text-xs font-semibold text-slate-500 mb-2">Incident Overview</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Total Incidents', value: summary.incidentOverview.totalIncidents },
                { label: 'Open Incidents', value: summary.incidentOverview.openIncidents },
                { label: 'Investigating', value: summary.incidentOverview.investigationsRunning },
                { label: 'Resolved & Verified', value: summary.incidentOverview.resolvedVerified, accent: 'text-emerald-700' },
                { label: 'Partially Recovered', value: summary.incidentOverview.partiallyRecovered, accent: 'text-amber-700' },
                { label: 'Failed / Inconclusive', value: summary.incidentOverview.failedOrInconclusive, accent: 'text-red-700' },
                { label: 'Critical Severity', value: summary.incidentOverview.criticalIncidents, accent: 'text-red-700' },
              ].map((stat) => (
                <div key={stat.label} className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-500">{stat.label}</div>
                  <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${stat.accent || 'text-slate-900'}`}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Operational Metrics & Service Health */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Operational Metrics</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-slate-500">Avg Investigation Duration</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.avgInvestigationDurationMs} ms
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Root-Cause Identification</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.rootCauseIdentificationRatePct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Reproduction Success</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.reproductionSuccessRatePct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Patch Test-Pass Rate</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.patchTestPassRatePct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Recovery Verification Rate</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.recoveryVerificationRatePct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Service Availability</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {summary.operationalMetrics.currentServiceAvailabilityPct}%
                  </div>
                </div>
              </div>
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Service Health Summary</h2>
                <button
                  onClick={() => onNavigate('services')}
                  className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                >
                  View Registry
                </button>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-emerald-700 font-medium">Healthy services</span>
                  <span className="font-mono font-semibold tabular-nums">{summary.serviceHealth.healthy}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-amber-700 font-medium">Degraded services</span>
                  <span className="font-mono font-semibold tabular-nums">{summary.serviceHealth.degraded}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-red-700 font-medium">Unavailable services</span>
                  <span className="font-mono font-semibold tabular-nums">{summary.serviceHealth.unavailable}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600 font-medium">Insufficient telemetry</span>
                  <span className="font-mono font-semibold tabular-nums">{summary.serviceHealth.insufficientTelemetry}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-700 font-medium">Services with active incidents</span>
                  <span className="font-mono font-semibold tabular-nums">{summary.serviceHealth.withActiveIncidents}</span>
                </div>
              </div>
            </section>
          </div>
        </>
      )}

      {/* Filtered Incidents Table */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Filtered Incidents ({filteredIncidents.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={filterProject}
              onChange={(e) => setFilterProject(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter by project"
            >
              <option value="all">All Projects</option>
              {projects.map((p) => (
                <option key={p.projectId} value={p.projectId}>{p.projectName}</option>
              ))}
            </select>
            <select
              value={filterService}
              onChange={(e) => setFilterService(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter by service"
            >
              <option value="all">All Services</option>
              {services.map((s) => (
                <option key={s.serviceId} value={s.serviceId}>{s.serviceName}</option>
              ))}
            </select>
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter by severity"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="investigating">Investigating</option>
              <option value="root_cause_identified">Root Cause Identified</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="partially_recovered">Partially Recovered</option>
              <option value="resolved_and_verified">Resolved & Verified</option>
              <option value="inconclusive">Inconclusive</option>
            </select>
            <select
              value={filterOwner}
              onChange={(e) => setFilterOwner(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter by owner"
            >
              <option value="all">All Owners</option>
              {uniqueOwners.map((ownerId) => (
                <option key={ownerId} value={ownerId}>{ownerId}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="border border-slate-200 rounded-md px-2 py-1 bg-white"
              aria-label="Filter from date"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Incident ID</th>
                <th className="py-2.5 px-4 font-semibold">Title</th>
                <th className="py-2.5 px-4 font-semibold">Severity</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold">Environment</th>
                <th className="py-2.5 px-4 font-semibold">Detected</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No incidents match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc) => (
                  <tr key={inc.incidentId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                      {inc.incidentId}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900">
                      <div className="font-medium">{inc.title}</div>
                      {inc.isSampleData && (
                        <div className="text-[11px] text-slate-500">Sample Scenario</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-medium capitalize">{inc.severity}</td>
                    <td className="py-2.5 px-4">{(inc.status || '').replace(/_/g, ' ')}</td>
                    <td className="py-2.5 px-4 capitalize">{inc.environment}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">
                      {(inc.detectedAt || '').slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        onClick={() => {
                          onSelectIncident(inc.incidentId);
                          onNavigate('incident-detail');
                        }}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Activity */}
      {summary && (
        <section className="bg-white border border-slate-200 rounded-lg p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Recent Operational Activity</h2>
          <div className="divide-y divide-slate-100">
            {summary.recentActivity.map((act) => (
              <div key={act.auditId} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-medium text-slate-900">{act.userName}</span>{' '}
                  <span className="text-slate-600">({act.action})</span> —{' '}
                  <span className="text-slate-700">{act.details}</span>
                </div>
                <span className="font-mono text-slate-500">{(act.timestamp || '').slice(0, 19).replace('T', ' ')}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
