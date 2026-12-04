import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type { AppRoute } from '../components/Layout';
import type {
  Hypothesis,
  RemediationProposal,
  ReproductionRun,
  ReproductionScenario,
  TestRun,
} from '../types/incidentpilot';

export const ReproductionWorkspacePage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { incidents, refreshWorkspace, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';

  const [scenarios, setScenarios] = useState<ReproductionScenario[]>([]);
  const [runs, setRuns] = useState<ReproductionRun[]>([]);
  const [selectedScenario, setSelectedScenario] = useState('INC-104');
  const [concurrency, setConcurrency] = useState(40);
  const [timeoutMs, setTimeoutMs] = useState(4500);
  const [payloadSizeKb, setPayloadSizeKb] = useState(32);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [scenRes, runsRes] = await Promise.all([
      apiRequest<{ scenarios: ReproductionScenario[] }>('/api/scenarios'),
      targetIncidentId
        ? apiRequest<{ runs: ReproductionRun[] }>(`/api/incidents/${targetIncidentId}/reproduction`)
        : apiRequest<{ runs: ReproductionRun[] }>('/api/reproductions'),
    ]);
    setScenarios(scenRes.scenarios);
    setRuns(runsRes.runs);
    const inc = incidents.find((i) => i.incidentId === targetIncidentId);
    if (inc?.scenarioId) setSelectedScenario(inc.scenarioId);
  };

  useEffect(() => {
    void load();
  }, [targetIncidentId, syncVersion]);

  const handleRunReproduction = async () => {
    if (!targetIncidentId) return;
    setError(null);
    setRunning(true);
    try {
      await apiRequest(`/api/incidents/${targetIncidentId}/reproduction`, {
        method: 'POST',
        body: JSON.stringify({
          scenarioId: selectedScenario,
          concurrency,
          timeoutMs,
          payloadSizeKb,
        }),
      });
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reproduction run failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Controlled Failure Reproduction &amp; Sandbox ({targetIncidentId})
          </h1>
          <p className="text-xs text-slate-600">
            Executes allowlisted reproduction scenarios across 10+ failure categories in an isolated environment with stripped secrets and configurable load constraints.
          </p>
        </div>
        <button onClick={() => onNavigate('remediation')} className="text-xs font-medium underline text-slate-800">
          Proceed to Proposed Fixes →
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {/* Runner Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reproduction Scenario (All 10+ Categories)
            </label>
            <select
              value={selectedScenario}
              onChange={(e) => setSelectedScenario(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            >
              {scenarios.map((s) => (
                <option key={s.scenarioId} value={s.scenarioId}>
                  {s.scenarioId} — {s.title} ({s.category})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Concurrency</label>
            <input
              type="number"
              min={5}
              max={200}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Timeout (ms)</label>
            <input
              type="number"
              min={500}
              max={30000}
              step={250}
              value={timeoutMs}
              onChange={(e) => setTimeoutMs(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
          <div className="lg:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Payload KB</label>
            <input
              type="number"
              min={1}
              max={512}
              value={payloadSizeKb}
              onChange={(e) => setPayloadSizeKb(Number(e.target.value))}
              className="w-full px-2 py-2 text-xs font-mono border border-slate-200 rounded-md"
            />
          </div>
          <div className="lg:col-span-2">
            {can('reproduction:run') && targetIncidentId && (
              <button
                disabled={running}
                onClick={() => void handleRunReproduction()}
                className="w-full px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                {running ? 'Running Sandbox...' : 'Run Reproduction'}
              </button>
            )}
          </div>
        </div>

        {scenarios
          .filter((s) => s.scenarioId === selectedScenario)
          .map((s) => (
            <div key={s.scenarioId} className="pt-3 border-t border-slate-100 text-xs space-y-1.5">
              <div className="font-semibold text-slate-900">
                Scenario Details · {s.isSynthetic ? 'SYNTHETIC TEST SCENARIO' : 'LIVE SCENARIO'}
              </div>
              <p className="text-slate-700">{s.description}</p>
              <div className="text-slate-600">
                <strong>Expected Symptoms:</strong> {(s.expectedSymptoms || []).join(' · ')}
              </div>
              <div className="text-slate-600">
                <strong>Steps:</strong> {(s.reproductionSteps || []).join(' → ')}
              </div>
            </div>
          ))}
      </div>

      {/* Execution History */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Sandbox Execution History ({runs.length})</h2>
        {runs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
            No reproduction runs recorded yet for {targetIncidentId}.
          </div>
        ) : (
          runs.map((run) => (
            <div key={run.runId} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="font-mono font-semibold text-slate-900">
                  {run.runId} · Scenario {run.scenarioId} · {run.environment}
                  {run.isSimulated ? ' · SIMULATED SANDBOX' : ''}
                </div>
                <span
                  className={`font-semibold ${
                    run.resultStatus === 'failure_reproduced'
                      ? 'text-amber-700'
                      : run.resultStatus === 'execution_failed'
                      ? 'text-red-700'
                      : 'text-slate-700'
                  }`}
                >
                  {run.resultStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="text-slate-500 font-mono">
                Limits: timeout={run.configuration?.timeoutMs ?? 2500}ms · mem={run.configuration?.memoryLimitMb ?? 512}MB · cpu={run.configuration?.cpuLimit ?? '1.0'} · net={run.configuration?.networkPolicy ?? 'isolated'}
              </div>
              <pre className="bg-slate-900 text-slate-100 p-3 rounded font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                {run.outputLog}
              </pre>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const RemediationPatchPage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { incidents, refreshWorkspace, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';

  const [hypotheses, setHypotheses] = useState<Hypothesis[]>([]);
  const [proposals, setProposals] = useState<RemediationProposal[]>([]);
  const [selectedHypId, setSelectedHypId] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!targetIncidentId) return;
    try {
      const [hypRes, remRes] = await Promise.all([
        apiRequest<{ hypotheses: Hypothesis[] }>(`/api/incidents/${targetIncidentId}/hypotheses`),
        apiRequest<{ proposals: RemediationProposal[] }>(`/api/incidents/${targetIncidentId}/remediation`),
      ]);
      const hyps = hypRes?.hypotheses || [];
      const props = remRes?.proposals || [];
      setHypotheses(hyps);
      setProposals(props);
      if (hyps[0]) setSelectedHypId(hyps[0].hypothesisId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load remediation state.');
    }
  };

  useEffect(() => {
    void load();
  }, [targetIncidentId, syncVersion]);

  const handlePropose = async (mode: 'live_ai' | 'sample_simulation') => {
    setError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/incidents/${targetIncidentId}/remediation`, {
        method: 'POST',
        body: JSON.stringify({ hypothesisId: selectedHypId, mode }),
      });
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate remediation.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (remediationId: string, action: 'approve' | 'reject' | 'request-changes') => {
    setError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/remediation/${remediationId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ comment }),
      });
      setComment('');
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Remediation Proposals, Patch Review & Human Approval ({targetIncidentId})
          </h1>
          <p className="text-xs text-slate-600">
            Proposed patches require explicit human approval before controlled test execution. Changes are never auto-deployed to production.
          </p>
        </div>
        <button onClick={() => onNavigate('testing')} className="text-xs font-medium underline text-slate-800">
          Proceed to Test Execution →
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {can('remediation:propose') && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Root-Cause Hypothesis
            </label>
            <select
              value={selectedHypId}
              onChange={(e) => setSelectedHypId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            >
              {hypotheses.length === 0 ? (
                <option value="">No hypotheses yet — run investigation first</option>
              ) : (
                hypotheses.map((h) => (
                  <option key={h.hypothesisId} value={h.hypothesisId}>
                    #{h.rank} {h.title} ({h.confidenceLevel})
                  </option>
                ))
              )}
            </select>
          </div>
          <button
            disabled={busy || hypotheses.length === 0}
            onClick={() => void handlePropose('live_ai')}
            className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            Generate Live AI Proposal
          </button>
          <button
            disabled={busy || hypotheses.length === 0}
            onClick={() => void handlePropose('sample_simulation')}
            className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md hover:bg-slate-50 disabled:opacity-50"
          >
            Generate Sample Proposal
          </button>
        </div>
      )}

      {proposals.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
          No remediation proposals created for {targetIncidentId} yet.
        </div>
      ) : (
        proposals.map((prop) => (
          <div key={prop.remediationId} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {prop.remediationId} · {prop.remediationType.replace(/_/g, ' ')} · Risk: {prop.riskLevel} · {prop.mode}
                </div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">{prop.title}</h2>
              </div>
              <div className="text-xs font-semibold">
                Approval:{' '}
                <span
                  className={
                    prop.approvalStatus === 'approved'
                      ? 'text-emerald-700'
                      : prop.approvalStatus === 'rejected'
                      ? 'text-red-700'
                      : 'text-amber-700'
                  }
                >
                  {prop.approvalStatus.replace(/_/g, ' ')}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-700">{prop.description}</p>
            <div className="text-xs text-slate-600">
              <strong>Expected Result:</strong> {prop.expectedResult}
            </div>

            {/* Code Patch Diff View */}
            {prop.filePath && (
              <div className="space-y-2">
                <div className="text-xs font-mono font-semibold text-slate-800">
                  Patch Review: {prop.filePath}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-red-700 mb-1">Original Code</div>
                    <pre className="bg-slate-900 text-red-200 p-3 rounded font-mono text-[11px] overflow-x-auto">
                      {prop.originalCode || '// N/A'}
                    </pre>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-700 mb-1">Proposed Code</div>
                    <pre className="bg-slate-900 text-emerald-200 p-3 rounded font-mono text-[11px] overflow-x-auto">
                      {prop.proposedCode || '// N/A'}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* Approval Controls */}
            {can('remediation:approve') && (
              <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Review comment (required for audit trail)..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 rounded-md"
                />
                <button
                  disabled={busy}
                  onClick={() => void handleDecision(prop.remediationId, 'approve')}
                  className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800"
                >
                  Approve Patch
                </button>
                <button
                  disabled={busy}
                  onClick={() => void handleDecision(prop.remediationId, 'request-changes')}
                  className="px-3 py-1.5 text-xs font-medium border border-amber-400 text-amber-800 rounded hover:bg-amber-50"
                >
                  Request Changes
                </button>
                <button
                  disabled={busy}
                  onClick={() => void handleDecision(prop.remediationId, 'reject')}
                  className="px-3 py-1.5 text-xs font-medium border border-red-300 text-red-700 rounded hover:bg-red-50"
                >
                  Reject
                </button>
              </div>
            )}

            {(prop.approvalHistory || []).length > 0 && (
              <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                <strong>Approval History:</strong>{' '}
                {(prop.approvalHistory || []).map((h) => `${h.actorName} (${h.decision}): "${h.comment}"`).join(' | ')}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
};

export const TestingResultsPage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { incidents, refreshWorkspace, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';
  const [proposals, setProposals] = useState<RemediationProposal[]>([]);
  const [testRuns, setTestRuns] = useState<TestRun[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!targetIncidentId) return;
    try {
      const remRes = await apiRequest<{ proposals: RemediationProposal[] }>(
        `/api/incidents/${targetIncidentId}/remediation`
      );
      const props = remRes?.proposals || [];
      setProposals(props);
      if (props.length > 0) {
        const allRuns = await Promise.all(
          props.map((p) =>
            apiRequest<{ testRuns: TestRun[] }>(`/api/remediation/${p.remediationId}/tests`).catch(() => ({ testRuns: [] }))
          )
        );
        setTestRuns(allRuns.flatMap((r) => r?.testRuns || []));
      } else {
        setTestRuns([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load test suite.');
    }
  };

  useEffect(() => {
    void load();
  }, [targetIncidentId, syncVersion]);

  const handleRunTests = async (remediationId: string) => {
    setError(null);
    setRunning(true);
    try {
      await apiRequest(`/api/remediation/${remediationId}/tests`, { method: 'POST' });
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const passed = testRuns.filter((t) => t.status === 'passed').length;
  const failed = testRuns.filter((t) => t.status === 'failed').length;
  const skipped = testRuns.filter((t) => t.status === 'skipped').length;
  const totalDuration = testRuns.reduce((sum, t) => sum + t.durationMs, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Controlled Test Execution & Results ({targetIncidentId})</h1>
          <p className="text-xs text-slate-600">
            Tests run inside isolated worker processes only after remediation approval. Never marks tests passed unless the runner exits 0.
          </p>
        </div>
        <button onClick={() => onNavigate('verification')} className="text-xs font-medium underline text-slate-800">
          Proceed to Recovery Verification →
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Tests', val: testRuns.length },
          { label: 'Passed', val: passed, cls: 'text-emerald-700' },
          { label: 'Failed', val: failed, cls: 'text-red-700' },
          { label: 'Skipped', val: skipped },
          { label: 'Total Duration', val: `${totalDuration}ms` },
        ].map((s) => (
          <div key={s.label} className="bg-white border border-slate-200 rounded-lg p-3.5">
            <div className="text-[11px] text-slate-500">{s.label}</div>
            <div className={`mt-1 text-xl font-bold font-mono tabular-nums ${s.cls || 'text-slate-900'}`}>
              {s.val}
            </div>
          </div>
        ))}
      </div>

      {/* Trigger per remediation */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Remediations Ready for Testing</h2>
        {proposals.length === 0 ? (
          <p className="text-xs text-slate-600">No remediation proposals exist for {targetIncidentId}.</p>
        ) : (
          proposals.map((p) => (
            <div key={p.remediationId} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-0 text-xs">
              <div>
                <span className="font-mono font-semibold">{p.remediationId}</span> — {p.title} (
                <strong>{p.approvalStatus}</strong>)
              </div>
              {can('tests:run') && (
                <button
                  disabled={running}
                  onClick={() => void handleRunTests(p.remediationId)}
                  className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {running ? 'Running...' : 'Run Controlled Test Suite'}
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Test Name</th>
              <th className="py-2.5 px-4 font-semibold">Type</th>
              <th className="py-2.5 px-4 font-semibold">Result</th>
              <th className="py-2.5 px-4 font-semibold">Duration</th>
              <th className="py-2.5 px-4 font-semibold">Output</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {testRuns.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  No test runs recorded yet.
                </td>
              </tr>
            ) : (
              testRuns.map((t) => (
                <tr key={t.testRunId}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{t.testName}</td>
                  <td className="py-2.5 px-4 font-mono">{t.testType}</td>
                  <td className={`py-2.5 px-4 font-semibold uppercase ${t.status === 'passed' ? 'text-emerald-700' : 'text-red-700'}`}>
                    {t.status}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{t.durationMs}ms</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{t.errorOutput || t.outputLog}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
