import React, { useEffect, useState } from 'react';
import {
  Download,
  Printer,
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
  Incident,
  IncidentStatus,
  RemediationProposal,
  VerificationResult,
} from '../../types/incidentpilot';
import { IncidentDetailPage, IncidentsPage } from '../IncidentsPages';
import { NotificationsPage } from '../PlatformAdminPages';
import { ServiceDetailPage } from '../ProjectsServicesPages';
import {
  IncidentReportPage,
  IncidentTimelinePage,
  RecoveryVerificationPage,
} from '../VerificationReportPages';

interface ManagerAnalyticsResponse {
  slaSummary: {
    withinSla: number;
    atRisk: number;
    breached: number;
    avgResolutionMinutes: number;
    mttaMinutes: number;
    pendingApprovals: number;
    verifiedCount: number;
    verificationTotal: number;
  };
  teamWorkload: Array<{
    userId: string;
    name: string;
    email: string;
    role: string;
    title?: string;
    assignedTotal: number;
    openCount: number;
    resolvedCount: number;
    criticalCount: number;
  }>;
  incidents: Incident[];
  verifications: VerificationResult[];
  remediations: RemediationProposal[];
}

export const ManagerPortalPages: React.FC<{
  route: RoleRouteId;
  selectedIncidentId: string;
  selectedServiceId: string;
  onSelectIncident: (id: string) => void;
  onNavigate: (route: RoleRouteId) => void;
}> = ({ route, selectedIncidentId, selectedServiceId, onSelectIncident, onNavigate }) => {
  const { user, refreshProfile } = useAuth();
  const { allIncidents, allServices, teamMembers, syncVersion, refreshWorkspace } = useWorkspace();

  const [reportsTab, setReportsTab] = useState<'approvals' | 'reports' | 'verification'>('approvals');
  const [analyticsTab, setAnalyticsTab] = useState<'sla' | 'notifications-profile'>('sla');

  const [analytics, setAnalytics] = useState<ManagerAnalyticsResponse | null>(null);
  const [assignIncidentId, setAssignIncidentId] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignPriority, setAssignPriority] = useState<'P1' | 'P2' | 'P3' | 'P4'>('P1');
  const [assignSlaMinutes, setAssignSlaMinutes] = useState(60);

  const [quickTriageId, setQuickTriageId] = useState('');
  const [quickStatus, setQuickStatus] = useState<IncidentStatus>('investigating');
  const [decisionNote, setDecisionNote] = useState('');

  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileTitle, setProfileTitle] = useState(user?.title || '');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapManagerAppRoute = (r: AppRoute): RoleRouteId => {
    if (r === 'incident-detail') return 'incident-detail';
    if (r === 'service-detail') return 'service-detail';
    if (r === 'incidents') return 'manager-incidents';
    if (r === 'reports' || r === 'verification' || r === 'timeline') return 'manager-reports';
    return 'manager-overview';
  };

  const loadAnalytics = async () => {
    try {
      const res = await apiRequest<ManagerAnalyticsResponse>('/api/manager/analytics');
      setAnalytics(res);
      const incList = res?.incidents || [];
      const teamList = res?.teamWorkload || [];
      const inc104 = incList.find((i) => i.incidentId === 'INC-104');
      if (!assignIncidentId && incList.length > 0) {
        setAssignIncidentId(inc104?.incidentId || incList[0].incidentId);
      }
      if (!quickTriageId && incList.length > 0) {
        setQuickTriageId(inc104?.incidentId || incList[0].incidentId);
      }
      if (!assignUserId && teamList.length > 0) {
        setAssignUserId(teamList[0].userId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load manager analytics.');
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [route, syncVersion]);

  const effectiveIncidentId =
    selectedIncidentId && allIncidents.some((i) => i.incidentId === selectedIncidentId)
      ? selectedIncidentId
      : allIncidents.find((i) => i.incidentId === 'INC-104')?.incidentId ||
        allIncidents[0]?.incidentId ||
        'INC-104';

  const handleAssignIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignIncidentId || !assignUserId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/incidents/${assignIncidentId}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          assignedUserId: assignUserId,
          priority: assignPriority,
          slaTargetMinutes: assignSlaMinutes,
        }),
      });
      await refreshWorkspace({ silent: true });
      await loadAnalytics();
      setFeedback(`Assigned ${assignIncidentId} (${assignPriority} · ${assignSlaMinutes}m SLA).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleQuickStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTriageId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/incidents/${quickTriageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: quickStatus }),
      });
      await refreshWorkspace({ silent: true });
      await loadAnalytics();
      setFeedback(`Updated ${quickTriageId} status to ${quickStatus}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status transition blocked.');
    }
  };

  const handleApprovalAction = async (
    remediationId: string,
    action: 'approve' | 'reject' | 'request-changes'
  ) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/remediation/${remediationId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          comment:
            decisionNote.trim() ||
            (action === 'approve'
              ? 'Approved by Engineering Manager for controlled test execution.'
              : action === 'request-changes'
              ? 'Changes requested by Engineering Manager.'
              : 'Rejected after safety review.'),
        }),
      });
      setDecisionNote('');
      await refreshWorkspace({ silent: true });
      await loadAnalytics();
      setFeedback(`Remediation ${remediationId} -> ${action}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval action failed.');
    }
  };

  const exportCsvSummary = () => {
    const headers = ['IncidentID', 'Title', 'Severity', 'Status', 'SLAStatus', 'AssignedUser', 'DetectedAt'];
    const rows = allIncidents.map((i) => [
      i.incidentId,
      `"${(i.title || '').replace(/"/g, '""')}"`,
      i.severity,
      i.status,
      i.slaStatus || 'within_sla',
      i.assignedUserId || 'unassigned',
      i.detectedAt,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'incidentpilot-manager-sla-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const feedbackBar = (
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
        ? 'bg-slate-950 text-emerald-300 border-slate-950'
        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
    }`;

  if (route === 'incident-detail') {
    return (
      <IncidentDetailPage
        incidentId={effectiveIncidentId}
        onNavigate={(r) => onNavigate(mapManagerAppRoute(r))}
      />
    );
  }

  if (route === 'service-detail') {
    return (
      <ServiceDetailPage
        serviceId={selectedServiceId || allServices[0]?.serviceId || ''}
        onNavigate={(r) => onNavigate(mapManagerAppRoute(r))}
        onSelectIncident={onSelectIncident}
      />
    );
  }

  if (route === 'manager-incidents') {
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Triage, Escalation & Lifecycle Control"
          title="Incident Control"
          subtitle="Filter active incidents across workspaces, adjust lifecycle states safely, and open deep-dive incident records."
          gradientClass="from-rose-950 via-slate-900 to-zinc-950"
          accentBarClass="bg-rose-400"
        />
        {feedbackBar}

        <form
          onSubmit={handleQuickStatusUpdate}
          className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3 text-xs"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="block font-medium text-slate-700 mb-1">Quick Triage Target Incident</label>
            <select
              value={quickTriageId}
              onChange={(e) => setQuickTriageId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
            >
              {allIncidents.map((i) => (
                <option key={i.incidentId} value={i.incidentId}>
                  {i.incidentId} — {i.title.slice(0, 40)} ({i.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Validated Next Status</label>
            <select
              value={quickStatus}
              onChange={(e) => setQuickStatus(e.target.value as IncidentStatus)}
              className="px-3 py-2 border border-slate-300 rounded"
            >
              <option value="investigating">Investigating</option>
              <option value="evidence_collection">Evidence Collection</option>
              <option value="root_cause_identified">Root Cause Identified</option>
              <option value="reproduction_in_progress">Reproduction In Progress</option>
              <option value="remediation_proposed">Remediation Proposed</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="testing">Testing</option>
              <option value="recovery_verification">Recovery Verification</option>
              <option value="inconclusive">Inconclusive</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-rose-800 hover:bg-rose-900 text-white font-semibold rounded whitespace-nowrap"
          >
            Update Status
          </button>
        </form>

        <IncidentsPage
          onNavigate={(r) => onNavigate(mapManagerAppRoute(r))}
          onSelectIncident={onSelectIncident}
        />
      </div>
    );
  }

  if (route === 'manager-team') {
    const workload = analytics?.teamWorkload || [];
    const engineers = teamMembers.filter((m) => m.role === 'engineer');

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Engineering Ownership, Priorities & SLA Commitments"
          title="Team & Assignment Management"
          subtitle="Assign incidents (including INC-104) to Engineers with explicit SLA targets and monitor active workload balance."
          gradientClass="from-teal-950 via-slate-900 to-amber-950"
          accentBarClass="bg-amber-400"
        />
        {feedbackBar}

        <form
          onSubmit={handleAssignIncident}
          className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Incident</label>
            <select
              value={assignIncidentId}
              onChange={(e) => setAssignIncidentId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
            >
              {allIncidents.map((i) => (
                <option key={i.incidentId} value={i.incidentId}>
                  {i.incidentId} — {i.title.slice(0, 32)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Assign Engineer</label>
            <select
              value={assignUserId}
              onChange={(e) => setAssignUserId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded"
            >
              {engineers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} ({m.title || 'Engineer'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Priority</label>
            <select
              value={assignPriority}
              onChange={(e) => setAssignPriority(e.target.value as 'P1' | 'P2' | 'P3' | 'P4')}
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
            >
              <option value="P1">P1 (Critical)</option>
              <option value="P2">P2 (High)</option>
              <option value="P3">P3 (Medium)</option>
              <option value="P4">P4 (Low)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">SLA Target (min)</label>
            <input
              type="number"
              min={15}
              value={assignSlaMinutes}
              onChange={(e) => setAssignSlaMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
            />
          </div>
          <button
            type="submit"
            className="py-2 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded"
          >
            Assign Incident
          </button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <HorizontalBarChart
            title="Active Incidents Assigned per Engineer"
            subtitle="Live open workload distribution across Engineers"
            items={workload.map((w) => ({
              label: w.name,
              value: w.assignedTotal,
              meta: `${w.openCount} open`,
              colorClass: w.openCount >= 3 ? 'bg-orange-500' : 'bg-emerald-600',
            }))}
          />
          <HorizontalBarChart
            title="Verified Resolved Incidents per Engineer"
            subtitle="Completed closed-loop recoveries"
            items={workload.map((w) => ({
              label: w.name,
              value: w.resolvedCount,
              meta: `${w.criticalCount} critical`,
              colorClass: 'bg-teal-600',
            }))}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Engineer</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Assigned</th>
                <th className="px-4 py-3">Open</th>
                <th className="px-4 py-3">Verified Resolved</th>
                <th className="px-4 py-3">Critical</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workload.map((m) => (
                <tr key={m.userId} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{m.email}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{m.title || 'Incident Engineer'}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{m.assignedTotal}</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-orange-700 font-semibold">{m.openCount}</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-emerald-700 font-semibold">
                    {m.resolvedCount}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-rose-700">{m.criticalCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (route === 'manager-reports') {
    const remediations = analytics?.remediations || [];
    const pendingPatches = remediations.filter((r) => r.approvalStatus === 'pending');

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Patch Sign-Off, Evidence Reports & Recovery Certification"
          title="Investigation & Recovery Reports"
          subtitle="Approve or request changes on Engineer patch proposals, inspect full root-cause reports, and certify recovery verification."
          gradientClass="from-indigo-950 via-violet-950 to-slate-950"
          accentBarClass="bg-violet-400"
          rightSlot={
            <div className="flex flex-wrap gap-2">
              <button
                onClick={exportCsvSummary}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-400 text-slate-950 rounded hover:bg-emerald-300 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV SLA Ledger
              </button>
              <button
                onClick={() => window.print()}
                className="px-3 py-1.5 text-xs font-semibold bg-white/15 text-white rounded hover:bg-white/25 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print View
              </button>
            </div>
          }
        />

        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] uppercase text-slate-500">Report Target Incident:</span>
            <select
              value={effectiveIncidentId}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded font-mono text-xs bg-slate-50"
            >
              {allIncidents.map((i) => (
                <option key={i.incidentId} value={i.incidentId}>
                  {i.incidentId} — {i.title.slice(0, 44)} ({i.status})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => setReportsTab('approvals')} className={tabBtn(reportsTab === 'approvals')}>
              Human Approval Queue ({pendingPatches.length})
            </button>
            <button onClick={() => setReportsTab('reports')} className={tabBtn(reportsTab === 'reports')}>
              Investigation Report
            </button>
            <button
              onClick={() => setReportsTab('verification')}
              className={tabBtn(reportsTab === 'verification')}
            >
              Verification &amp; Timeline
            </button>
          </div>
        </div>

        {feedbackBar}

        {reportsTab === 'approvals' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Manager Review Comment (Recorded in Immutable Audit Trail)
              </label>
              <input
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="e.g., Timeout ceiling & retry backoff look safe for controlled sandbox testing."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>

            {remediations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
                No remediation proposals created yet.
              </div>
            ) : (
              remediations.map((rem) => (
                <div key={rem.remediationId} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] text-indigo-800 font-semibold">
                        {rem.remediationId} · {rem.incidentId} · Risk: {rem.riskLevel} · {rem.filePath || 'patch'}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5">{rem.title}</h3>
                      <p className="text-slate-600 mt-1">{rem.description}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 font-mono text-[11px] uppercase rounded-xs ${
                        rem.approvalStatus === 'approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : rem.approvalStatus === 'pending'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      {(rem.approvalStatus || '').replace(/_/g, ' ')}
                    </span>
                  </div>

                  {rem.proposedCode && (
                    <pre className="p-3 bg-slate-950 text-emerald-200 rounded font-mono text-[11px] overflow-x-auto">
                      {rem.proposedCode}
                    </pre>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => void handleApprovalAction(rem.remediationId, 'approve')}
                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded"
                    >
                      Approve Patch
                    </button>
                    <button
                      onClick={() => void handleApprovalAction(rem.remediationId, 'request-changes')}
                      className="px-3 py-1.5 border border-amber-400 text-amber-900 font-medium rounded hover:bg-amber-50"
                    >
                      Request Changes
                    </button>
                    <button
                      onClick={() => void handleApprovalAction(rem.remediationId, 'reject')}
                      className="px-3 py-1.5 border border-rose-300 text-rose-800 font-medium rounded hover:bg-rose-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {reportsTab === 'reports' && <IncidentReportPage incidentId={effectiveIncidentId} />}

        {reportsTab === 'verification' && (
          <div className="space-y-6">
            <RecoveryVerificationPage
              incidentId={effectiveIncidentId}
              onNavigate={(r) => onNavigate(mapManagerAppRoute(r))}
            />
            <IncidentTimelinePage incidentId={effectiveIncidentId} />
          </div>
        )}
      </div>
    );
  }

  if (route === 'manager-analytics') {
    const sla = analytics?.slaSummary;

    const handleSaveProfile = async (e: React.FormEvent) => {
      e.preventDefault();
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName, title: profileTitle }),
      });
      await refreshProfile();
      setFeedback('Engineering Manager settings saved.');
    };

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="SLA Adherence, MTTR & Service Reliability"
          title="Reliability & Performance Analytics"
          subtitle="Track mean time to acknowledge, mean time to resolve, SLA compliance, and live microservice availability."
          gradientClass="from-emerald-950 via-neutral-950 to-amber-950"
          accentBarClass="bg-amber-400"
        />

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setAnalyticsTab('sla')} className={tabBtn(analyticsTab === 'sla')}>
            SLA &amp; Service Reliability
          </button>
          <button
            onClick={() => setAnalyticsTab('notifications-profile')}
            className={tabBtn(analyticsTab === 'notifications-profile')}
          >
            Notifications &amp; Manager Settings
          </button>
        </div>

        {feedbackBar}

        {analyticsTab === 'sla' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Mean Time to Ack</div>
                <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                  {sla?.mttaMinutes ?? 5} min
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Mean Time to Resolve</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
                  {sla?.avgResolutionMinutes ?? 44} min
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">Within SLA</div>
                <div className="text-2xl font-bold text-teal-700 mt-1 font-mono tabular-nums">
                  {sla?.withinSla ?? 0}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] font-mono text-slate-500 uppercase">At Risk / Breached</div>
                <div className="text-2xl font-bold text-orange-700 mt-1 font-mono tabular-nums">
                  {(sla?.atRisk ?? 0) + (sla?.breached ?? 0)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <TrendLineChart
                title="Weekly MTTR Improvement Trend (Minutes)"
                subtitle="Average incident resolution duration across workspaces"
                strokeColor="#059669"
                unit="m"
                points={[
                  { label: 'W1', value: 78 },
                  { label: 'W2', value: 66 },
                  { label: 'W3', value: 58 },
                  { label: 'W4', value: 51 },
                  { label: 'Current', value: sla?.avgResolutionMinutes ?? 44 },
                ]}
              />
              <DonutChart
                title="SLA Compliance Breakdown"
                subtitle="Active & historical incident response windows"
                centerLabel="Incidents"
                segments={[
                  { label: 'Within SLA', value: sla?.withinSla ?? 0, color: '#059669' },
                  { label: 'At Risk', value: sla?.atRisk ?? 0, color: '#f59e0b' },
                  { label: 'Breached', value: sla?.breached ?? 0, color: '#dc2626' },
                ]}
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Environment</th>
                    <th className="px-4 py-3">Live Health</th>
                    <th className="px-4 py-3">Related Incidents</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allServices.map((s) => (
                    <tr key={s.serviceId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">{s.serviceName}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{s.environment}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono rounded-xs ${
                            s.healthStatus === 'healthy'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {s.healthStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {allIncidents.filter((i) => i.serviceId === s.serviceId).length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {analyticsTab === 'notifications-profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
              <h3 className="font-display text-sm font-bold text-slate-900">Engineering Manager Profile</h3>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role Title</label>
                <input
                  value={profileTitle}
                  onChange={(e) => setProfileTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-emerald-700 text-white font-semibold rounded">
                Save Manager Settings
              </button>
            </form>
            <NotificationsPage />
          </div>
        )}
      </div>
    );
  }

  // Default: manager-overview
  const sla = analytics?.slaSummary;
  const openIncidents = allIncidents.filter((i) => i.status !== 'resolved_and_verified');
  const inc104 = allIncidents.find((i) => i.incidentId === 'INC-104') || allIncidents[0];

  return (
    <div className="space-y-6">
      <FeatureBanner
        eyebrow="Engineering Leadership Dashboard"
        title="Manager Overview"
        subtitle="Coordinate incident ownership, clear human patch approvals, uphold SLA commitments, and certify verified recoveries."
        gradientClass="from-slate-950 via-emerald-950 to-teal-900"
        accentBarClass="bg-emerald-400"
        imageSrc="/src/assets/images/portal_manager_warroom_1795272300498.jpg"
        rightSlot={
          <button
            onClick={() => {
              setReportsTab('approvals');
              onNavigate('manager-reports');
            }}
            className="px-3.5 py-2 text-xs font-semibold bg-emerald-400 text-slate-950 rounded hover:bg-emerald-300 whitespace-nowrap"
          >
            Review Pending Approvals ({sla?.pendingApprovals ?? 0})
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Open Incidents</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{openIncidents.length}</div>
          <div className="text-xs text-rose-700 mt-1 font-mono">
            {openIncidents.filter((i) => i.severity === 'critical').length} critical severity
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Average MTTR</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
            {sla?.avgResolutionMinutes ?? 44}m
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono">MTTA {sla?.mttaMinutes ?? 5}m</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Pending Approvals</div>
          <div className="text-2xl font-bold text-orange-700 mt-1 tabular-nums">{sla?.pendingApprovals ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Awaiting sign-off</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Verified Recoveries</div>
          <div className="text-2xl font-bold text-teal-700 mt-1 tabular-nums">{sla?.verifiedCount ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Before/after attested</div>
        </div>
      </div>

      {inc104 && (
        <div className="bg-white border border-emerald-300 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <div className="font-mono text-[11px] uppercase text-emerald-800 font-semibold">
              Flagship Priority Incident · {inc104.incidentId} ({inc104.priority || 'P1'})
            </div>
            <div className="text-sm font-bold text-slate-950 mt-0.5">{inc104.title}</div>
            <div className="text-slate-600 mt-0.5">
              Status: <strong className="font-mono">{inc104.status}</strong> · SLA Target:{' '}
              {inc104.slaTargetMinutes ?? 60}m ({inc104.slaStatus || 'within_sla'})
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                setAssignIncidentId(inc104.incidentId);
                onNavigate('manager-team');
              }}
              className="px-3 py-1.5 border border-slate-300 rounded font-semibold hover:bg-slate-50 whitespace-nowrap"
            >
              Assign &amp; SLA
            </button>
            <button
              onClick={() => {
                onSelectIncident(inc104.incidentId);
                setReportsTab('approvals');
                onNavigate('manager-reports');
              }}
              className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded hover:bg-emerald-800 whitespace-nowrap"
            >
              Review Patch &amp; Report →
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <DonutChart
          title="SLA Status Overview"
          subtitle="Real-time target adherence across active workspaces"
          centerLabel="Total"
          segments={[
            { label: 'Within SLA', value: sla?.withinSla ?? 0, color: '#10b981' },
            { label: 'At Risk', value: sla?.atRisk ?? 0, color: '#fb923c' },
            { label: 'Breached', value: sla?.breached ?? 0, color: '#e11d48' },
          ]}
        />
        <HorizontalBarChart
          title="Engineer Workload & Open Incidents"
          subtitle="Current open queue per Engineer"
          items={(analytics?.teamWorkload || []).map((w) => ({
            label: w.name,
            value: w.openCount,
            meta: `${w.resolvedCount} resolved`,
            colorClass: w.openCount >= 3 ? 'bg-orange-500' : 'bg-emerald-600',
          }))}
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Priority Triage Watchlist</h3>
          <button
            onClick={() => onNavigate('manager-incidents')}
            className="text-xs font-medium text-emerald-700 underline"
          >
            Open All Incidents →
          </button>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {allIncidents.slice(0, 6).map((inc) => (
            <div key={inc.incidentId} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[11px] text-slate-500">
                  {inc.incidentId} · {inc.priority || 'P2'} · {inc.severity.toUpperCase()} · {inc.status}
                </div>
                <div className="font-semibold text-slate-900">{inc.title}</div>
              </div>
              <button
                onClick={() => {
                  onSelectIncident(inc.incidentId);
                  onNavigate('incident-detail');
                }}
                className="px-2.5 py-1 border border-slate-300 rounded hover:bg-emerald-50 font-medium"
              >
                Review
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
