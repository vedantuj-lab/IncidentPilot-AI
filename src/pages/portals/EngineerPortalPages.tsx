import React, { useEffect, useState } from 'react';
import {
  Activity,
  Container,
  GitCommit,
  RefreshCw,
} from 'lucide-react';
import {
  DonutChart,
  FeatureBanner,
  HorizontalBarChart,
} from '../../components/charts/VisualWidgets';
import type { AppRoute } from '../../components/Layout';
import type { RoleRouteId } from '../../components/RoleLayouts';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import type {
  ConfidenceLevel,
  ContainerMetric,
  DeploymentRecord,
  EnvironmentType,
  Incident,
  IncidentStatus,
  RemediationProposal,
  Service,
  ServiceHealthStatus,
  TestRun,
} from '../../types/incidentpilot';
import { IncidentDetailPage } from '../IncidentsPages';
import { InvestigationWorkspacePage } from '../InvestigationWorkspacePage';
import { NotificationsPage } from '../PlatformAdminPages';
import {
  DependencyMapPage,
  ServiceDetailPage,
  ServicesPage,
} from '../ProjectsServicesPages';
import {
  RemediationPatchPage,
  ReproductionWorkspacePage,
  TestingResultsPage,
} from '../ReproductionTestingPages';
import {
  DeploymentHistoryPage,
  LogExplorerPage,
  MetricsExplorerPage,
  TraceExplorerPage,
} from '../TelemetryPages';
import {
  RecoveryVerificationPage,
  SimilarIncidentsPage,
} from '../VerificationReportPages';

interface EngineerWorkspaceResponse {
  assignedIncidents: Incident[];
  allIncidents: Incident[];
  errorClusters: Array<{
    fingerprint: string;
    service: string;
    count: number;
    latestTimestamp: string;
    sampleMessage: string;
    incidentId?: string;
  }>;
  remediations: RemediationProposal[];
  testRuns: TestRun[];
  deployments: DeploymentRecord[];
}

interface InfraResponse {
  containers: ContainerMetric[];
  services: Service[];
  deployments: DeploymentRecord[];
  aggregates: {
    avgCpuPct: number;
    avgMemoryPct: number;
    totalRestarts: number;
    degradedContainers: number;
  };
}

export const EngineerPortalPages: React.FC<{
  route: RoleRouteId;
  selectedIncidentId: string;
  selectedServiceId: string;
  onSelectIncident: (id: string) => void;
  onSelectService: (id: string) => void;
  onNavigate: (route: RoleRouteId) => void;
}> = ({
  route,
  selectedIncidentId,
  selectedServiceId,
  onSelectIncident,
  onSelectService,
  onNavigate,
}) => {
  const { user, can } = useAuth();
  const {
    activeProjectId,
    allIncidents,
    allServices,
    logs,
    traces,
    hypotheses,
    reproductions,
    verifications,
    syncVersion,
    refreshWorkspace,
  } = useWorkspace();

  const [obsTab, setObsTab] = useState<'logs' | 'traces' | 'metrics' | 'services'>('logs');
  const [recoveryTab, setRecoveryTab] = useState<
    'infra' | 'deployments' | 'fixes' | 'testing' | 'verification'
  >('infra');

  const [engData, setEngData] = useState<EngineerWorkspaceResponse | null>(null);
  const [infra, setInfra] = useState<InfraResponse | null>(null);
  const [restartingId, setRestartingId] = useState<string | null>(null);

  // Incident Workspace state
  const [noteBody, setNoteBody] = useState('');
  const [scratchpad, setScratchpad] = useState(
    '// Engineer Scratchpad\n// Correlating payment-service connection pool timeouts with checkout v4.19.2...'
  );

  // Manual hypothesis form state
  const [hypTitle, setHypTitle] = useState('');
  const [hypExplanation, setHypExplanation] = useState('');
  const [hypConfidence, setHypConfidence] = useState<ConfidenceLevel>('high');
  const [hypSupporting, setHypSupporting] = useState('');
  const [hypContradictory, setHypContradictory] = useState('');
  const [hypNextStep, setHypNextStep] = useState('');

  // Record new deployment form state
  const [depServiceId, setDepServiceId] = useState('');
  const [depVersion, setDepVersion] = useState('');
  const [depCommitId, setDepCommitId] = useState('');
  const [depEnv, setDepEnv] = useState<EnvironmentType>('production');
  const [depMessage, setDepMessage] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapEngAppRoute = (r: AppRoute): RoleRouteId => {
    if (r === 'incident-detail') return 'incident-detail';
    if (r === 'service-detail') return 'service-detail';
    if (r === 'logs' || r === 'traces' || r === 'metrics' || r === 'services') return 'eng-observability';
    if (r === 'investigation' || r === 'hypotheses') return 'eng-investigation';
    if (r === 'reproduction') return 'eng-reproduction';
    if (
      r === 'remediation' ||
      r === 'testing' ||
      r === 'verification' ||
      r === 'deployments' ||
      r === 'dependencies'
    ) {
      if (r === 'remediation') setRecoveryTab('fixes');
      if (r === 'testing') setRecoveryTab('testing');
      if (r === 'verification') setRecoveryTab('verification');
      if (r === 'deployments' || r === 'dependencies') setRecoveryTab('deployments');
      return 'eng-recovery';
    }
    if (r === 'incidents') return 'eng-workspace';
    return 'eng-overview';
  };

  const loadEngineerData = async () => {
    try {
      const [wsRes, infraRes] = await Promise.all([
        apiRequest<EngineerWorkspaceResponse>('/api/developer/workspace'),
        apiRequest<InfraResponse>('/api/devops/infrastructure'),
      ]);
      setEngData(wsRes);
      setInfra(infraRes);
      const svcList = infraRes?.services || [];
      if (!depServiceId && svcList.length > 0) {
        setDepServiceId(svcList[0].serviceId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load engineer workbench.');
    }
  };

  useEffect(() => {
    void loadEngineerData();
  }, [route, syncVersion]);

  const effectiveIncidentId =
    selectedIncidentId && allIncidents.some((i) => i.incidentId === selectedIncidentId)
      ? selectedIncidentId
      : allIncidents.find((i) => i.incidentId === 'INC-104')?.incidentId ||
        engData?.assignedIncidents[0]?.incidentId ||
        allIncidents[0]?.incidentId ||
        'INC-104';

  const activeIncident = allIncidents.find((i) => i.incidentId === effectiveIncidentId);

  const handleUpdateIncidentStatus = async (status: IncidentStatus) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/incidents/${effectiveIncidentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await refreshWorkspace({ silent: true });
      await loadEngineerData();
      setFeedback(`Updated ${effectiveIncidentId} status to ${status}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status transition blocked.');
    }
  };

  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/incidents/${effectiveIncidentId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: noteBody }),
      });
      setNoteBody('');
      await refreshWorkspace({ silent: true });
      setFeedback(`Posted engineering note on ${effectiveIncidentId}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to post note.');
    }
  };

  const handleUpdateServiceHealth = async (serviceId: string, healthStatus: ServiceHealthStatus) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/services/${serviceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ healthStatus }),
      });
      await refreshWorkspace({ silent: true });
      await loadEngineerData();
      setFeedback(`Service health updated -> ${healthStatus} (synced across portals).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update service health.');
    }
  };

  const handleAddManualHypothesis = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest(`/api/incidents/${effectiveIncidentId}/hypotheses`, {
        method: 'POST',
        body: JSON.stringify({
          title: hypTitle,
          explanation: hypExplanation,
          confidenceLevel: hypConfidence,
          supportingEvidence: hypSupporting,
          contradictoryEvidence: hypContradictory,
          recommendedNextStep: hypNextStep,
        }),
      });
      setHypTitle('');
      setHypExplanation('');
      setHypSupporting('');
      setHypContradictory('');
      setHypNextStep('');
      await refreshWorkspace({ silent: true });
      setFeedback(`Added evidence-linked hypothesis on ${effectiveIncidentId}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add hypothesis.');
    }
  };

  const handleRestartPod = async (containerId: string) => {
    setRestartingId(containerId);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ container: ContainerMetric }>(
        `/api/devops/containers/${containerId}/restart`,
        { method: 'POST' }
      );
      await loadEngineerData();
      await refreshWorkspace({ silent: true });
      setFeedback(`Triggered rolling restart for ${res.container.podName} (${res.container.serviceName}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restart pod.');
    } finally {
      setRestartingId(null);
    }
  };

  const handleRecordDeployment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !depServiceId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/projects/${activeProjectId}/deployments`, {
        method: 'POST',
        body: JSON.stringify({
          serviceId: depServiceId,
          version: depVersion,
          commitId: depCommitId,
          environment: depEnv,
          commitMessage: depMessage,
        }),
      });
      setDepVersion('');
      setDepCommitId('');
      setDepMessage('');
      await loadEngineerData();
      await refreshWorkspace({ silent: true });
      setFeedback(`Recorded new deployment ${depVersion} to ${depEnv}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record deployment.');
    }
  };

  const incidentSelectorBar = (
    <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] uppercase text-slate-500">Active Incident:</span>
        <select
          value={effectiveIncidentId}
          onChange={(e) => onSelectIncident(e.target.value)}
          className="px-3 py-1.5 border border-slate-300 rounded font-mono text-xs bg-slate-50"
        >
          {allIncidents.map((i) => (
            <option key={i.incidentId} value={i.incidentId}>
              {i.incidentId} — {(i.title || '').slice(0, 44)} ({(i.status || '').replace(/_/g, ' ')})
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => onNavigate('eng-workspace')}
          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-medium whitespace-nowrap"
        >
          Workspace
        </button>
        <button
          onClick={() => onNavigate('eng-observability')}
          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-cyan-50 font-medium whitespace-nowrap"
        >
          Observability
        </button>
        <button
          onClick={() => onNavigate('eng-investigation')}
          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-violet-50 font-medium whitespace-nowrap"
        >
          AI Investigation
        </button>
        <button
          onClick={() => onNavigate('eng-reproduction')}
          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-emerald-50 font-medium whitespace-nowrap"
        >
          Reproduction Lab
        </button>
        <button
          onClick={() => {
            setRecoveryTab('fixes');
            onNavigate('eng-recovery');
          }}
          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-amber-50 font-medium whitespace-nowrap"
        >
          Fix &amp; Recovery
        </button>
      </div>
    </div>
  );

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
        ? 'bg-slate-950 text-cyan-300 border-slate-950'
        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
    }`;

  if (route === 'incident-detail') {
    return (
      <IncidentDetailPage
        incidentId={effectiveIncidentId}
        onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
      />
    );
  }

  if (route === 'service-detail') {
    return (
      <ServiceDetailPage
        serviceId={selectedServiceId || allServices[0]?.serviceId || ''}
        onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
        onSelectIncident={onSelectIncident}
      />
    );
  }

  if (route === 'eng-workspace') {
    const relatedLogs = logs.filter((l) => l.incidentId === effectiveIncidentId);
    const relatedTraces = traces.filter((t) => t.incidentId === effectiveIncidentId);
    const relatedHyps = hypotheses.filter((h) => h.incidentId === effectiveIncidentId);

    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Triage, Notes & Debug Context · Burgundy & Charcoal"
          title={`Incident Workspace · ${effectiveIncidentId}`}
          subtitle="Update validated lifecycle status, review stack traces & error logs, post engineering handoff notes, and compare similar incidents."
          gradientClass="from-rose-950 via-zinc-900 to-neutral-950"
          accentBarClass="bg-rose-400"
        />
        {incidentSelectorBar}
        {feedbackBar}

        {activeIncident && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="max-w-2xl">
              <div className="font-mono text-[11px] text-rose-800 font-semibold">
                {activeIncident.incidentId} · {activeIncident.priority || 'P1'} ·{' '}
                {activeIncident.severity.toUpperCase()} · Env: {activeIncident.environment}
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-1">{activeIncident.title}</h2>
              <p className="text-slate-600 mt-1">{activeIncident.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {can('incidents:edit') && (
                <select
                  value={activeIncident.status}
                  onChange={(e) => void handleUpdateIncidentStatus(e.target.value as IncidentStatus)}
                  className="px-3 py-2 border border-slate-300 rounded font-mono text-xs"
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
                  <option value="resolved_and_verified">Resolved &amp; Verified (requires check)</option>
                  <option value="partially_recovered">Partially Recovered</option>
                  <option value="inconclusive">Inconclusive</option>
                </select>
              )}
              <button
                onClick={() => onNavigate('incident-detail')}
                className="px-3 py-2 bg-slate-900 text-white font-semibold rounded hover:bg-slate-800"
              >
                Full Detail Record →
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-zinc-950 text-zinc-100 border border-zinc-800 rounded-lg p-4">
              <div className="text-[11px] font-mono uppercase text-cyan-400 mb-2">
                Correlated Error Logs ({relatedLogs.length})
              </div>
              <div className="space-y-1.5 font-mono text-[11px] max-h-52 overflow-y-auto">
                {relatedLogs.map((l) => (
                  <div key={l.logId} className="border-b border-zinc-800 pb-1">
                    <span className="text-rose-400">[{l.level}]</span> {l.service}: {l.message}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
              <h3 className="font-mono uppercase text-slate-700 font-semibold">
                Engineering Handoff Note &amp; Comment
              </h3>
              <form onSubmit={handlePostNote} className="flex gap-2">
                <input
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Share findings, reproduction parameters, or rollback readiness..."
                  className="flex-1 px-3 py-2 border border-slate-300 rounded"
                />
                <button type="submit" className="px-4 py-2 bg-rose-900 text-white font-semibold rounded">
                  Post Note
                </button>
              </form>
            </div>

            <SimilarIncidentsPage
              incidentId={effectiveIncidentId}
              onSelectIncident={onSelectIncident}
              onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs">
              <div className="font-mono uppercase text-slate-700 font-semibold mb-2">
                Trace Spans ({relatedTraces.length}) &amp; Hypotheses ({relatedHyps.length})
              </div>
              <div className="space-y-2">
                {relatedTraces.map((t) => (
                  <div key={t.spanId} className="p-2 border border-slate-200 rounded flex justify-between font-mono text-[11px]">
                    <span>
                      {t.serviceName} · {t.operationName}
                    </span>
                    <span className={t.status === 'error' ? 'text-rose-700 font-bold' : 'text-slate-600'}>
                      {t.durationMs}ms ({t.status})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs">
              <label className="block font-mono uppercase text-slate-700 font-semibold mb-2">
                Engineer Scratchpad
              </label>
              <textarea
                rows={8}
                value={scratchpad}
                onChange={(e) => setScratchpad(e.target.value)}
                className="w-full p-3 font-mono text-xs border border-slate-300 rounded bg-slate-50"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (route === 'eng-observability') {
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Unified Telemetry · Navy & Teal"
          title="Observability"
          subtitle="Inspect structured logs, OpenTelemetry distributed trace waterfalls, Prometheus time-series metrics, and live Service Health controls."
          gradientClass="from-slate-950 via-cyan-950 to-teal-950"
          accentBarClass="bg-teal-400"
        />
        {incidentSelectorBar}
        {feedbackBar}

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setObsTab('logs')} className={tabBtn(obsTab === 'logs')}>
            Logs Explorer
          </button>
          <button onClick={() => setObsTab('traces')} className={tabBtn(obsTab === 'traces')}>
            Traces Waterfall
          </button>
          <button onClick={() => setObsTab('metrics')} className={tabBtn(obsTab === 'metrics')}>
            Metrics Explorer
          </button>
          <button onClick={() => setObsTab('services')} className={tabBtn(obsTab === 'services')}>
            Service Health ({allServices.length})
          </button>
        </div>

        {obsTab === 'logs' && <LogExplorerPage incidentId={effectiveIncidentId} />}
        {obsTab === 'traces' && <TraceExplorerPage incidentId={effectiveIncidentId} />}
        {obsTab === 'metrics' && <MetricsExplorerPage incidentId={effectiveIncidentId} />}
        {obsTab === 'services' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <div className="p-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Service Health Controls (Synced Cross-Portal)
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-mono text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Environment</th>
                    <th className="px-4 py-3">Current Status</th>
                    <th className="px-4 py-3 text-right">Update Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allServices.map((svc) => (
                    <tr key={svc.serviceId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">{svc.serviceName}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{svc.environment}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{svc.healthStatus}</td>
                      <td className="px-4 py-3 text-right">
                        {can('services:manage') ? (
                          <select
                            value={svc.healthStatus}
                            onChange={(e) =>
                              void handleUpdateServiceHealth(svc.serviceId, e.target.value as ServiceHealthStatus)
                            }
                            className="px-2.5 py-1 border border-slate-300 rounded font-mono text-[11px]"
                          >
                            <option value="healthy">healthy</option>
                            <option value="degraded">degraded</option>
                            <option value="unavailable">unavailable</option>
                            <option value="insufficient_telemetry">insufficient_telemetry</option>
                            <option value="disabled">disabled</option>
                          </select>
                        ) : (
                          <span className="text-slate-500">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ServicesPage
              onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
              onSelectService={onSelectService}
            />
          </div>
        )}
      </div>
    );
  }

  if (route === 'eng-investigation') {
    const deployments = engData?.deployments || [];
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Evidence-First Root Cause Engine · Violet & Gold"
          title="AI Investigation & Hypothesis Workbench"
          subtitle="Execute Gemini AI or Sample Simulation investigations, correlate suspect deployments, and author manual evidence-linked hypotheses."
          gradientClass="from-violet-950 via-zinc-900 to-amber-950"
          accentBarClass="bg-amber-400"
        />
        {incidentSelectorBar}
        {feedbackBar}

        <InvestigationWorkspacePage
          incidentId={effectiveIncidentId}
          onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
        />

        {can('investigations:start') && (
          <form
            onSubmit={handleAddManualHypothesis}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Author Evidence-Linked Hypothesis ({effectiveIncidentId})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Hypothesis Title</label>
                <input
                  required
                  value={hypTitle}
                  onChange={(e) => setHypTitle(e.target.value)}
                  placeholder="e.g., Unbounded connection wait queue on payment gateway"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Confidence Level</label>
                <select
                  value={hypConfidence}
                  onChange={(e) => setHypConfidence(e.target.value as ConfidenceLevel)}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="insufficient_evidence">Insufficient Evidence</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 mb-1">Technical Explanation</label>
                <textarea
                  required
                  rows={2}
                  value={hypExplanation}
                  onChange={(e) => setHypExplanation(e.target.value)}
                  placeholder="Explain mechanism linking observed logs, trace spans, and recent code changes..."
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Supporting Evidence (one per line)</label>
                <textarea
                  rows={2}
                  value={hypSupporting}
                  onChange={(e) => setHypSupporting(e.target.value)}
                  placeholder="span-104-b 5012ms timeout"
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Contradictory / Caveat Notes</label>
                <textarea
                  rows={2}
                  value={hypContradictory}
                  onChange={(e) => setHypContradictory(e.target.value)}
                  placeholder="CPU remained normal at 42%"
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Recommended Next Step</label>
                <input
                  value={hypNextStep}
                  onChange={(e) => setHypNextStep(e.target.value)}
                  placeholder="Reproduce under 40 concurrent workers"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>
            <button type="submit" className="px-4 py-2 bg-violet-800 hover:bg-violet-900 text-white font-semibold rounded">
              Save Evidence-Linked Hypothesis
            </button>
          </form>
        )}

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <GitCommit className="w-4 h-4 text-violet-700" />
            Recent Code Change &amp; Deployment Correlations ({deployments.length})
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {deployments.slice(0, 5).map((dep) => (
              <div key={dep.deploymentId} className="py-2.5">
                <div className="font-mono text-[11px] text-violet-800 font-semibold">
                  {dep.serviceName} · {dep.version} ({dep.commitId}) · {dep.environment}
                </div>
                <div className="text-slate-800 mt-0.5">{dep.commitMessage}</div>
                {dep.correlationNote && (
                  <div className="text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1 mt-1">
                    {dep.correlationNote}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (route === 'eng-reproduction') {
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Isolated Sandbox · Forest Green & Graphite"
          title="Reproduction Lab"
          subtitle="Select any of the 10+ failure scenarios (including INC-104), tune concurrency/timeout/payload parameters, and capture reproducible telemetry."
          gradientClass="from-emerald-950 via-zinc-900 to-zinc-950"
          accentBarClass="bg-emerald-400"
        />
        {incidentSelectorBar}
        {feedbackBar}
        <ReproductionWorkspacePage
          incidentId={effectiveIncidentId}
          onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
        />
      </div>
    );
  }

  if (route === 'eng-recovery') {
    const containers = infra?.containers || [];
    return (
      <div className="space-y-6">
        <FeatureBanner
          eyebrow="Containers, Deployments, Patches & Verification · Emerald & Orange"
          title="Infrastructure, Fix & Recovery"
          subtitle="Inspect pods & dependencies, record deployments, propose remediation diffs, run controlled tests, and verify recovery metrics."
          gradientClass="from-emerald-950 via-neutral-950 to-amber-950"
          accentBarClass="bg-amber-400"
        />
        {incidentSelectorBar}
        {feedbackBar}

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setRecoveryTab('infra')} className={tabBtn(recoveryTab === 'infra')}>
            Infrastructure &amp; Containers ({containers.length})
          </button>
          <button
            onClick={() => setRecoveryTab('deployments')}
            className={tabBtn(recoveryTab === 'deployments')}
          >
            Deployments &amp; Dependencies
          </button>
          <button onClick={() => setRecoveryTab('fixes')} className={tabBtn(recoveryTab === 'fixes')}>
            Proposed Fixes
          </button>
          <button onClick={() => setRecoveryTab('testing')} className={tabBtn(recoveryTab === 'testing')}>
            Controlled Tests
          </button>
          <button
            onClick={() => setRecoveryTab('verification')}
            className={tabBtn(recoveryTab === 'verification')}
          >
            Recovery Verification
          </button>
        </div>

        {recoveryTab === 'infra' && (
          <div className="space-y-5">
            {infra && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-mono text-slate-500 uppercase">Avg Cluster CPU</div>
                  <div className="text-2xl font-bold text-emerald-800 mt-1 font-mono tabular-nums">
                    {infra.aggregates.avgCpuPct}%
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-mono text-slate-500 uppercase">Avg Memory Util</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
                    {infra.aggregates.avgMemoryPct}%
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-mono text-slate-500 uppercase">Total Pod Restarts</div>
                  <div className="text-2xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
                    {infra.aggregates.totalRestarts}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-mono text-slate-500 uppercase">Degraded Pods</div>
                  <div className="text-2xl font-bold text-rose-700 mt-1 font-mono tabular-nums">
                    {infra.aggregates.degradedContainers}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Container className="w-4 h-4 text-emerald-700" /> Container &amp; Pod Metrics
                </span>
                <button
                  onClick={() => void loadEngineerData()}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded hover:bg-slate-50 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Refresh
                </button>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-950 text-stone-200 font-mono text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3">Pod / Node</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">CPU</th>
                    <th className="px-4 py-3">Memory</th>
                    <th className="px-4 py-3">Restarts</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {containers.map((c) => (
                    <tr key={c.containerId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">{c.podName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {c.nodeName} · {c.environment}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{c.serviceName}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono uppercase rounded-xs ${
                            c.status === 'running'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">{c.cpuPct}%</td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {c.memoryMb} / {c.memoryLimitMb} MB
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-amber-800 font-semibold">{c.restarts}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          disabled={restartingId === c.containerId}
                          onClick={() => void handleRestartPod(c.containerId)}
                          className="px-2.5 py-1 bg-emerald-900 hover:bg-emerald-800 text-white rounded text-[11px] font-semibold disabled:opacity-50"
                        >
                          {restartingId === c.containerId ? 'Restarting...' : 'Rolling Restart'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {recoveryTab === 'deployments' && (
          <div className="space-y-6">
            {can('services:manage') && (
              <form
                onSubmit={handleRecordDeployment}
                className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end"
              >
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Target Service</label>
                  <select
                    value={depServiceId}
                    onChange={(e) => setDepServiceId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  >
                    {allServices.map((s) => (
                      <option key={s.serviceId} value={s.serviceId}>
                        {s.serviceName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Version Tag</label>
                  <input
                    required
                    value={depVersion}
                    onChange={(e) => setDepVersion(e.target.value)}
                    placeholder="v4.19.3-fix"
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Commit SHA</label>
                  <input
                    value={depCommitId}
                    onChange={(e) => setDepCommitId(e.target.value)}
                    placeholder="e82f41a"
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Environment</label>
                  <select
                    value={depEnv}
                    onChange={(e) => setDepEnv(e.target.value as EnvironmentType)}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  >
                    <option value="staging">staging</option>
                    <option value="sandbox">sandbox</option>
                    <option value="production">production</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="py-2 px-4 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded"
                >
                  Record Deployment
                </button>
                <div className="sm:col-span-2 lg:col-span-5">
                  <input
                    value={depMessage}
                    onChange={(e) => setDepMessage(e.target.value)}
                    placeholder="Deployment change summary (e.g., Added 2500ms timeout guard & pool ceiling)..."
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                  />
                </div>
              </form>
            )}

            <DeploymentHistoryPage />
            <DependencyMapPage
              onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
              onSelectService={onSelectService}
            />
          </div>
        )}

        {recoveryTab === 'fixes' && (
          <RemediationPatchPage
            incidentId={effectiveIncidentId}
            onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
          />
        )}

        {recoveryTab === 'testing' && (
          <TestingResultsPage
            incidentId={effectiveIncidentId}
            onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
          />
        )}

        {recoveryTab === 'verification' && (
          <RecoveryVerificationPage
            incidentId={effectiveIncidentId}
            onNavigate={(r) => onNavigate(mapEngAppRoute(r))}
          />
        )}
      </div>
    );
  }

  // Default: eng-overview
  const assigned = engData?.assignedIncidents || [];
  const clusters = engData?.errorClusters || [];
  const patches = engData?.remediations || [];
  const tests = engData?.testRuns || [];
  const inc104 = allIncidents.find((i) => i.incidentId === 'INC-104') || assigned[0] || allIncidents[0];

  return (
    <div className="space-y-6">
      <FeatureBanner
        eyebrow="Unified Engineering Workbench · Graphite & Cyan"
        title="Engineer Overview"
        subtitle="Investigate root causes, inspect live logs/traces/metrics, reproduce failures in sandbox, propose code fixes, and verify recovery."
        gradientClass="from-zinc-950 via-slate-900 to-cyan-950"
        accentBarClass="bg-cyan-400"
        imageSrc="/src/assets/images/portal_developer_desk_1795272299420.jpg"
        rightSlot={
          <button
            onClick={() => {
              if (inc104) onSelectIncident(inc104.incidentId);
              onNavigate('eng-workspace');
            }}
            className="px-3.5 py-2 text-xs font-semibold bg-cyan-400 text-slate-950 rounded hover:bg-cyan-300 whitespace-nowrap"
          >
            Open {inc104?.incidentId || 'INC-104'} Workspace
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Assigned To Me</div>
          <div className="text-2xl font-bold text-cyan-800 mt-1 tabular-nums">{assigned.length}</div>
          <div className="text-xs text-slate-500 mt-1">{user?.name}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Error Clusters</div>
          <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{clusters.length}</div>
          <div className="text-xs text-slate-500 mt-1">Unique stack fingerprints</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Proposed Fixes</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{patches.length}</div>
          <div className="text-xs text-slate-500 mt-1">
            {patches.filter((p) => p.approvalStatus === 'pending').length} awaiting manager sign-off
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-mono text-slate-500 uppercase">Tests &amp; Verifications</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
            {tests.filter((t) => t.status === 'passed').length}/{tests.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {reproductions.length} reproductions · {verifications.length} verifications
          </div>
        </div>
      </div>

      {inc104 && (
        <div className="bg-white border border-cyan-300 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <div className="font-mono text-[11px] uppercase text-cyan-800 font-semibold">
              Active Demo Incident · {inc104.incidentId} ({inc104.severity.toUpperCase()})
            </div>
            <div className="text-sm font-bold text-slate-950 mt-0.5">{inc104.title}</div>
            <div className="text-slate-600 mt-0.5">{inc104.description}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                onSelectIncident(inc104.incidentId);
                onNavigate('eng-investigation');
              }}
              className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded hover:bg-slate-800 whitespace-nowrap"
            >
              Run AI Investigation
            </button>
            <button
              onClick={() => {
                onSelectIncident(inc104.incidentId);
                onNavigate('eng-reproduction');
              }}
              className="px-3 py-1.5 border border-slate-300 rounded font-semibold hover:bg-slate-50 whitespace-nowrap"
            >
              Reproduce in Lab
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <HorizontalBarChart
          title="Top Error Fingerprints by Occurrence"
          subtitle="Recurring exceptions across assigned services"
          items={clusters.slice(0, 5).map((c) => ({
            label: `${c.service}: ${c.fingerprint}`,
            value: c.count,
            colorClass: 'bg-cyan-700',
          }))}
        />
        <DonutChart
          title="Remediation Proposal Status"
          subtitle="Human approval & verification readiness across patches"
          centerLabel="Patches"
          segments={[
            { label: 'Approved', value: patches.filter((p) => p.approvalStatus === 'approved').length, color: '#10b981' },
            { label: 'Pending Approval', value: patches.filter((p) => p.approvalStatus === 'pending').length, color: '#f59e0b' },
            {
              label: 'Rejected / Changes',
              value: patches.filter((p) => p.approvalStatus === 'rejected' || p.approvalStatus === 'changes_requested').length,
              color: '#e11d48',
            },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Assigned Incident Queue</h3>
            <button
              onClick={() => onNavigate('eng-workspace')}
              className="text-xs font-medium text-cyan-700 underline"
            >
              Open Incident Workspace →
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(assigned.length > 0 ? assigned : allIncidents).slice(0, 5).map((inc) => (
              <div key={inc.incidentId} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {inc.incidentId} · {inc.severity.toUpperCase()} · {inc.status}
                  </div>
                  <div className="font-semibold text-slate-900">{inc.title}</div>
                </div>
                <button
                  onClick={() => {
                    onSelectIncident(inc.incidentId);
                    onNavigate('eng-investigation');
                  }}
                  className="px-3 py-1 bg-slate-900 text-white rounded hover:bg-slate-800"
                >
                  Investigate
                </button>
              </div>
            ))}
          </div>
        </div>

        <NotificationsPage />
      </div>
    </div>
  );
};
