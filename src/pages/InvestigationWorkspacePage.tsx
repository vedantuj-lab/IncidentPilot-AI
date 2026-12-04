import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type { AppRoute } from '../components/Layout';
import type { Hypothesis, InvestigationRun, InvestigationStep } from '../types/incidentpilot';

export const InvestigationWorkspacePage: React.FC<{
  incidentId: string;
  onNavigate: (route: AppRoute) => void;
}> = ({ incidentId, onNavigate }) => {
  const { can } = useAuth();
  const { incidents, refreshWorkspace, syncVersion } = useWorkspace();
  const targetIncidentId = incidentId || incidents[0]?.incidentId || '';

  const [runs, setRuns] = useState<InvestigationRun[]>([]);
  const [hypotheses, setHypotheses] = useState<Hypothesis[]>([]);
  const [steps, setSteps] = useState<InvestigationStep[]>([]);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiModel, setAiModel] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!targetIncidentId) return;
    try {
      const res = await apiRequest<{
        runs: InvestigationRun[];
        hypotheses: Hypothesis[];
        steps: InvestigationStep[];
        aiStatus: { provider: string; model: string; isConfigured: boolean };
      }>(`/api/incidents/${targetIncidentId}/investigation`);
      setRuns(res?.runs || []);
      setHypotheses(res?.hypotheses || []);
      setSteps(res?.steps || []);
      setAiConfigured(Boolean(res?.aiStatus?.isConfigured));
      setAiModel(res?.aiStatus?.model || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load investigation state.');
    }
  };

  useEffect(() => {
    void load();
  }, [targetIncidentId, syncVersion]);

  const startInvestigation = async (simulate: boolean) => {
    setError(null);
    setRunning(true);
    try {
      const endpoint = simulate
        ? `/api/incidents/${targetIncidentId}/investigation/simulate`
        : `/api/incidents/${targetIncidentId}/investigation/start`;
      await apiRequest(endpoint, { method: 'POST' });
      await load();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Investigation execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const latestRun = runs[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            AI Investigation & Root-Cause Hypotheses ({targetIncidentId})
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Distinguishes strictly between observed telemetry facts, ranked AI hypotheses, contradictory evidence, and uncertainty.
          </p>
        </div>

        {can('investigations:start') && targetIncidentId && (
          <div className="flex flex-wrap gap-2">
            <button
              disabled={running}
              onClick={() => void startInvestigation(false)}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              {running ? 'Investigating...' : 'Run Live AI Investigation'}
            </button>
            <button
              disabled={running}
              onClick={() => void startInvestigation(true)}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-900 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              Run Sample Simulation
            </button>
          </div>
        )}
      </div>

      {/* AI Provider Transparency */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong>AI Provider:</strong> Gemini ({aiModel || 'gemini-4-hydrogen'}) · Status:{' '}
          <span className={aiConfigured ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
            {aiConfigured ? 'Configured (server-side GEMINI_API_KEY active)' : 'Not configured — use Sample Simulation or configure GEMINI_API_KEY in Secrets'}
          </span>
        </div>
        <button onClick={() => onNavigate('reproduction')} className="font-medium underline text-slate-800">
          Proceed to Failure Reproduction →
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Latest Run Transparency Report */}
      {latestRun && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div className="font-semibold text-slate-900">
              Latest Run: <span className="font-mono">{latestRun.investigationId}</span> ({latestRun.mode === 'sample_simulation' ? 'SAMPLE SIMULATION' : 'LIVE AI'})
            </div>
            <div className="font-mono text-slate-500">
              {latestRun.provider} · {latestRun.durationMs}ms · Result: {latestRun.overallResult}
            </div>
          </div>
          <p className="text-sm text-slate-800">{latestRun.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <div className="font-semibold text-slate-700">Evidence Inspected</div>
              <ul className="mt-1 list-disc list-inside text-slate-600">
                {latestRun.inspectedSources.map((s, idx) => <li key={idx}>{s}</li>)}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-700">Unavailable Sources & Limitations</div>
              <ul className="mt-1 list-disc list-inside text-slate-600">
                {[...latestRun.unavailableSources, ...latestRun.limitations].map((s, idx) => <li key={idx}>{s}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Ranked Hypotheses */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Root-Cause Hypotheses ({hypotheses.length})
        </h2>
        {hypotheses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
            No hypotheses generated yet for {targetIncidentId}. Start an investigation above.
          </div>
        ) : (
          hypotheses.map((h) => (
            <div key={h.hypothesisId} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    Rank #{h.rank} · {h.hypothesisId} · Affected: {h.affectedService}
                  </div>
                  <h3 className="mt-0.5 text-base font-semibold text-slate-900">{h.title}</h3>
                </div>
                <div className="text-xs font-semibold">
                  Confidence:{' '}
                  <span
                    className={
                      h.confidenceLevel === 'high'
                        ? 'text-emerald-700'
                        : h.confidenceLevel === 'insufficient_evidence'
                        ? 'text-red-700'
                        : 'text-amber-700'
                    }
                  >
                    {(h.confidenceLevel || '').replace(/_/g, ' ')}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-700">{h.explanation}</p>
              <p className="text-xs text-slate-600">
                <strong>Confidence rationale:</strong> {h.confidenceExplanation}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
                <div>
                  <div className="font-semibold text-emerald-800">Supporting Evidence</div>
                  <ul className="mt-1 list-disc list-inside text-slate-700 space-y-1">
                    {(h.supportingEvidence || []).length > 0 ? (
                      h.supportingEvidence.map((ev, i) => <li key={i}>{ev}</li>)
                    ) : (
                      <li className="text-slate-500">None recorded</li>
                    )}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-amber-800">Contradictory / Correlation Notes</div>
                  <ul className="mt-1 list-disc list-inside text-slate-700 space-y-1">
                    {(h.contradictoryEvidence || []).length > 0 ? (
                      h.contradictoryEvidence.map((ev, i) => <li key={i}>{ev}</li>)
                    ) : (
                      <li className="text-slate-500">No contradictory evidence found</li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  <strong>Recommended next step:</strong> {h.recommendedNextStep}
                </span>
                <button
                  onClick={() => onNavigate('remediation')}
                  className="px-3 py-1.5 border border-slate-300 rounded font-medium hover:bg-slate-50"
                >
                  Propose Remediation
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Execution Steps */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Investigation Tool Steps ({steps.length})</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {steps.map((s) => (
            <div key={s.stepId} className="py-2 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-mono text-slate-500">[{s.toolUsed}]</span>{' '}
                <strong className="text-slate-900">{s.action}</strong> — {s.result}
              </div>
              <span className="font-mono text-slate-500">{(s.startedAt || '').slice(0, 19).replace('T', ' ')}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
