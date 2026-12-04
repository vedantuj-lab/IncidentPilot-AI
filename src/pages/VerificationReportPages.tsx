import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type { AppRoute } from '../components/Layout';
import type {
  Incident,
  IncidentReport,
  InvestigationStep,
  VerificationResult,
} from '../types/incidentpilot';

export const RecoveryVerificationPage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { incidents, refreshWorkspace, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';

  const [verifications, setVerifications] = useState<VerificationResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!targetIncidentId) return;
    const res = await apiRequest<{ verifications: VerificationResult[] }>(
      `/api/incidents/${targetIncidentId}/verification`
    );
    setVerifications(res.verifications);
  };

  useEffect(() => {
    void load();
  }, [targetIncidentId, syncVersion]);

  const handleVerify = async () => {
    setError(null);
    setRunning(true);
    try {
      await apiRequest(`/api/incidents/${targetIncidentId}/verification`, { method: 'POST' });
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setRunning(false);
    }
  };

  const latest = verifications[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Independent Recovery Verification & Before/After Comparison ({targetIncidentId})
          </h1>
          <p className="text-xs text-slate-600">
            Reruns the failure scenario, executes health & regression checks, and compares before/after metrics before certifying recovery.
          </p>
        </div>
        <div className="flex gap-2">
          {can('verification:run') && targetIncidentId && (
            <button
              disabled={running}
              onClick={() => void handleVerify()}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              {running ? 'Verifying...' : 'Run Independent Recovery Checks'}
            </button>
          )}
          <button
            onClick={() => onNavigate('reports')}
            className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md"
          >
            Open Final Report
          </button>
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {!latest ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
          No recovery verification runs recorded yet for {targetIncidentId}.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="text-xs font-mono text-slate-500">
                Verification {latest.verificationId} · Verified by {latest.verifiedBy} · {latest.verifiedAt}
              </div>
              <span
                className={`text-sm font-bold ${
                  latest.resultStatus === 'resolved_and_verified'
                    ? 'text-emerald-700'
                    : latest.resultStatus === 'partially_recovered'
                    ? 'text-amber-700'
                    : 'text-red-700'
                }`}
              >
                {(latest.resultStatus || '').replace(/_/g, ' ').toUpperCase()}
              </span>
            </div>
            <p className="text-sm text-slate-900">{latest.summary}</p>
          </div>

          {/* Before-and-After Comparison Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Before-and-After Telemetry Comparison</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Metric</th>
                  <th className="py-2.5 px-4 font-semibold">Before Remediation</th>
                  <th className="py-2.5 px-4 font-semibold">After Remediation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                <tr>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">Error Rate (%)</td>
                  <td className="py-2.5 px-4">{latest.beforeMetrics.errorRatePct ?? 'Insufficient data'}</td>
                  <td className="py-2.5 px-4">{latest.afterMetrics.errorRatePct ?? 'Insufficient data'}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">Response Latency p95 (ms)</td>
                  <td className="py-2.5 px-4">{latest.beforeMetrics.latencyP95Ms ?? 'Insufficient data'}</td>
                  <td className="py-2.5 px-4">{latest.afterMetrics.latencyP95Ms ?? 'Insufficient data'}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">Service Availability (%)</td>
                  <td className="py-2.5 px-4">{latest.beforeMetrics.availabilityPct ?? 'Insufficient data'}</td>
                  <td className="py-2.5 px-4">{latest.afterMetrics.availabilityPct ?? 'Insufficient data'}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">Failed Requests</td>
                  <td className="py-2.5 px-4">{latest.beforeMetrics.failedRequests ?? 'Insufficient data'}</td>
                  <td className="py-2.5 px-4">{latest.afterMetrics.failedRequests ?? 'Insufficient data'}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">Active DB Connections</td>
                  <td className="py-2.5 px-4">{latest.beforeMetrics.dbConnectionsActive ?? 'Insufficient data'}</td>
                  <td className="py-2.5 px-4">{latest.afterMetrics.dbConnectionsActive ?? 'Insufficient data'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Individual Verification Checks */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Verification Conditions Evaluated</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {latest.checks.map((chk, idx) => (
                <div key={idx} className="py-2.5 flex flex-wrap justify-between gap-2">
                  <div>
                    <strong className="text-slate-900">{chk.checkName}</strong> —{' '}
                    <span className="text-slate-600">{chk.detail}</span>
                  </div>
                  <span className={`font-semibold ${chk.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                    {chk.passed ? 'PASSED' : 'FAILED'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const IncidentReportPage: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const { can } = useAuth();
  const { incidents, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';
  const [report, setReport] = useState<IncidentReport | null>(null);

  useEffect(() => {
    if (!targetIncidentId) return;
    apiRequest<{ report: IncidentReport }>(`/api/incidents/${targetIncidentId}/report`)
      .then((r) => setReport(r.report))
      .catch(() => undefined);
  }, [targetIncidentId, syncVersion]);

  const handleExport = async (format: 'markdown' | 'json') => {
    const content = await apiRequest<string | IncidentReport>(
      `/api/incidents/${targetIncidentId}/report/export?format=${format}`
    );
    const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    const blob = new Blob([text], {
      type: format === 'json' ? 'application/json' : 'text/markdown',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${targetIncidentId}-report.${format === 'json' ? 'json' : 'md'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) return <div className="text-sm text-slate-600 p-4">Loading incident report...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Incident Recovery Report — {report.incident.incidentId}
          </h1>
          <p className="text-xs text-slate-600">
            Generated {report.generatedAt} · Final Status: <strong>{(report.finalStatus || '').replace(/_/g, ' ')}</strong>
          </p>
        </div>
        {can('reports:export') && (
          <div className="flex gap-2">
            <button
              onClick={() => void handleExport('markdown')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md"
            >
              Export Markdown
            </button>
            <button
              onClick={() => void handleExport('json')}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-md"
            >
              Export JSON
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 text-xs">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">1. Summary & Symptoms</h2>
          <p className="mt-1 text-slate-700">{report.incident.title} — {report.incident.description}</p>
          <p className="mt-1 text-slate-500">
            Affected Service: {report.affectedService?.serviceName || report.incident.serviceId} · Severity: {report.incident.severity}
          </p>
        </div>

        <div className="pt-4 border-t border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">2. Root-Cause Hypotheses ({(report.hypotheses || []).length})</h2>
          {(report.hypotheses || []).map((h) => (
            <div key={h.hypothesisId} className="mt-2 p-3 bg-slate-50 rounded border border-slate-200">
              <div className="font-semibold text-slate-900">#{h.rank} {h.title} ({h.confidenceLevel})</div>
              <div className="mt-1 text-slate-700">{h.explanation}</div>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">3. Reproduction & Remediation</h2>
          <p className="mt-1 text-slate-700">
            Reproduction runs: {(report.reproductions || []).length} · Remediation proposals: {(report.remediations || []).length} · Tests executed: {(report.testRuns || []).length}
          </p>
        </div>

        <div className="pt-4 border-t border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">4. Recovery Verification & Remaining Risks</h2>
          <p className="mt-1 text-slate-700">
            {report.verification ? report.verification.summary : 'Recovery verification has not yet run.'}
          </p>
          <ul className="mt-2 list-disc list-inside text-slate-600">
            {(report.remainingRisks || []).map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
};

export const SimilarIncidentsPage: React.FC<{
  incidentId: string;
  onSelectIncident: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onSelectIncident, onNavigate }) => {
  const { incidents } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';
  const [similar, setSimilar] = useState<Array<{
    incident: Incident;
    similarityScore: number;
    explanation: string;
    previousTestSummary: { total: number; passed: number };
  }>>([]);

  useEffect(() => {
    if (!targetIncidentId) return;
    apiRequest<{ similar: typeof similar }>(`/api/incidents/${targetIncidentId}/similar`)
      .then((r) => setSimilar(r.similar))
      .catch(() => undefined);
  }, [targetIncidentId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Similar Historical Incidents ({targetIncidentId})</h1>
        <p className="text-xs text-slate-600">
          Compares error patterns, affected services, and log terms. Historical similarity is a diagnostic reference, never proof of identical root cause.
        </p>
      </div>

      {similar.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
          No closely matching historical incidents found.
        </div>
      ) : (
        <div className="space-y-3">
          {similar.map((item) => (
            <div key={item.incident.incidentId} className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap justify-between gap-4 text-xs">
              <div>
                <div className="font-mono font-semibold text-slate-900">
                  {item.incident.incidentId} · Match score: {item.similarityScore}% · Status: {(item.incident.status || '').replace(/_/g, ' ')}
                </div>
                <div className="text-sm font-medium text-slate-900 mt-0.5">{item.incident.title}</div>
                <div className="text-slate-600 mt-1">{item.explanation}</div>
                <div className="text-slate-500 mt-1">
                  Previous test summary: {item.previousTestSummary.passed}/{item.previousTestSummary.total} passed
                </div>
              </div>
              <button
                onClick={() => {
                  onSelectIncident(item.incident.incidentId);
                  onNavigate('incident-detail');
                }}
                className="self-start px-3 py-1.5 border border-slate-300 rounded font-medium hover:bg-slate-50"
              >
                Inspect Incident
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const IncidentTimelinePage: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const { incidents, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';
  const [steps, setSteps] = useState<InvestigationStep[]>([]);

  useEffect(() => {
    if (!targetIncidentId) return;
    apiRequest<{ steps: InvestigationStep[] }>(`/api/incidents/${targetIncidentId}/investigation`)
      .then((r) => setSteps(r.steps))
      .catch(() => undefined);
  }, [targetIncidentId, syncVersion]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Chronological Investigation Timeline ({targetIncidentId})</h1>
        <p className="text-xs text-slate-600">Timestamped operational record from detection through verification.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        {steps.length === 0 ? (
          <p className="text-xs text-slate-600">No timeline events recorded yet.</p>
        ) : (
          <ol className="space-y-4">
            {steps.map((s) => (
              <li key={s.stepId} className="pb-4 border-b border-slate-100 last:border-0 text-xs">
                <div className="flex flex-wrap justify-between text-slate-500 font-mono">
                  <span>{s.startedAt}</span>
                  <span>tool: {s.toolUsed} · status: {s.status}</span>
                </div>
                <div className="mt-1 font-semibold text-slate-900">{s.action}</div>
                <div className="mt-0.5 text-slate-700">{s.result}</div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};
