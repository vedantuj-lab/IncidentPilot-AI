import React, { useEffect, useMemo, useState } from 'react';
import { MetricSeriesChart } from '../components/charts/TelemetryCharts';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/apiClient';
import type {
  DeploymentRecord,
  LogRecord,
  MetricSeries,
  TraceSpan,
} from '../types/incidentpilot';

export const LogExplorerPage: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const { activeProjectId, services, syncVersion } = useWorkspace();
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [scopeIncidentOnly, setScopeIncidentOnly] = useState(Boolean(incidentId));
  const [groupRepeated, setGroupRepeated] = useState(false);
  const [selectedLog, setSelectedLog] = useState<LogRecord | null>(null);

  // Structured JSON log ingestion
  const [ingestService, setIngestService] = useState('payment-service');
  const [ingestLevel, setIngestLevel] = useState<'ERROR' | 'WARN' | 'INFO'>('ERROR');
  const [ingestMessage, setIngestMessage] = useState('');
  const [ingestError, setIngestError] = useState<string | null>(null);

  const loadLogs = async () => {
    if (!activeProjectId) return;
    if (scopeIncidentOnly && incidentId) {
      const res = await apiRequest<{ logs: LogRecord[] }>(`/api/incidents/${incidentId}/evidence`);
      setLogs(res.logs);
    } else {
      const res = await apiRequest<{ logs: LogRecord[] }>(`/api/projects/${activeProjectId}/telemetry`);
      setLogs(res.logs);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [activeProjectId, incidentId, scopeIncidentOnly, syncVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter !== 'all' && l.level !== levelFilter) return false;
      if (serviceFilter !== 'all' && l.service !== serviceFilter) return false;
      if (q && !`${l.service} ${l.message} ${l.traceId || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, search, levelFilter, serviceFilter]);

  const groupedPatterns = useMemo(() => {
    const map = new Map<string, { fingerprint: string; service: string; level: string; message: string; count: number }>();
    for (const l of filtered) {
      const key = l.fingerprint || `${l.service}:${l.message}`;
      const existing = map.get(key);
      if (existing) {
        existing.count++;
      } else {
        map.set(key, { fingerprint: key, service: l.service, level: l.level, message: l.message, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filtered]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngestError(null);
    try {
      await apiRequest(`/api/projects/${activeProjectId}/logs/ingest`, {
        method: 'POST',
        body: JSON.stringify({
          service: ingestService,
          level: ingestLevel,
          message: ingestMessage,
          incidentId: incidentId || undefined,
          environment: 'staging',
        }),
      });
      setIngestMessage('');
      await loadLogs();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Failed to ingest log.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Structured Log Explorer</h1>
          <p className="text-xs text-slate-600">
            Search, filter, group repeated error patterns, and ingest structured JSON logs.
          </p>
        </div>
        {incidentId && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={scopeIncidentOnly}
              onChange={(e) => setScopeIncidentOnly(e.target.checked)}
            />
            Scope to {incidentId}
          </label>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap gap-2 items-center text-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search message, service, or trace_id..."
          className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-200 rounded-md"
        />
        <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="all">All Levels</option>
          <option value="ERROR">ERROR</option>
          <option value="WARN">WARN</option>
          <option value="INFO">INFO</option>
        </select>
        <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-md">
          <option value="all">All Services</option>
          {Array.from(new Set(logs.map((l) => l.service))).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button
          onClick={() => setGroupRepeated((v) => !v)}
          className={`px-3 py-1.5 rounded-md border font-medium ${
            groupRepeated ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          {groupRepeated ? 'Showing Grouped Patterns' : 'Group Repeated Errors'}
        </button>
      </div>

      {/* Ingest structured log */}
      <form onSubmit={handleIngest} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
        <div className="text-xs font-semibold text-slate-900">Ingest Structured JSON Log Record</div>
        {ingestError && <div className="text-xs text-red-700">{ingestError}</div>}
        <div className="flex flex-wrap gap-2 text-xs">
          <select value={ingestService} onChange={(e) => setIngestService(e.target.value)} className="border border-slate-200 rounded px-2.5 py-1.5">
            {services.map((s) => (
              <option key={s.serviceId} value={(s.serviceName || '').toLowerCase().replace(/\s+/g, '-')}>
                {s.serviceName}
              </option>
            ))}
          </select>
          <select value={ingestLevel} onChange={(e) => setIngestLevel(e.target.value as 'ERROR' | 'WARN' | 'INFO')} className="border border-slate-200 rounded px-2.5 py-1.5">
            <option value="ERROR">ERROR</option>
            <option value="WARN">WARN</option>
            <option value="INFO">INFO</option>
          </select>
          <input
            type="text"
            required
            value={ingestMessage}
            onChange={(e) => setIngestMessage(e.target.value)}
            placeholder="e.g., Connection acquisition timeout after 5000ms"
            className="flex-1 min-w-[220px] border border-slate-200 rounded px-3 py-1.5"
          />
          <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium">
            Ingest Log
          </button>
        </div>
      </form>

      {groupRepeated ? (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {groupedPatterns.map((g) => (
            <div key={g.fingerprint} className="p-3.5 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-mono font-semibold text-slate-900">
                  [{g.level}] {g.service} · {g.fingerprint}
                </div>
                <div className="text-slate-700 mt-0.5">{g.message}</div>
              </div>
              <span className="font-mono font-bold text-slate-900 tabular-nums">{g.count}x</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 px-4 font-semibold">Timestamp</th>
                <th className="py-2 px-4 font-semibold">Level</th>
                <th className="py-2 px-4 font-semibold">Service</th>
                <th className="py-2 px-4 font-semibold">Message</th>
                <th className="py-2 px-4 font-semibold">Trace ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {filtered.map((l) => (
                <tr
                  key={l.logId}
                  onClick={() => setSelectedLog(l)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-2 px-4 text-slate-500 whitespace-nowrap">{l.timestamp}</td>
                  <td className={`py-2 px-4 font-semibold ${l.level === 'ERROR' ? 'text-red-700' : l.level === 'WARN' ? 'text-amber-700' : 'text-slate-700'}`}>
                    {l.level}
                  </td>
                  <td className="py-2 px-4 text-slate-900">{l.service}</td>
                  <td className="py-2 px-4 font-sans text-slate-800">{l.message}</td>
                  <td className="py-2 px-4 text-slate-500">{l.traceId || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedLog && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex justify-between items-center mb-2">
            <h3 className="text-xs font-semibold text-slate-900">Raw Structured JSON Record</h3>
            <button onClick={() => setSelectedLog(null)} className="text-xs text-slate-500 underline">Close</button>
          </div>
          <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3 rounded overflow-x-auto">
            {JSON.stringify(selectedLog, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};

export const MetricsExplorerPage: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const { activeProjectId, integrations, syncVersion } = useWorkspace();
  const [metrics, setMetrics] = useState<MetricSeries[]>([]);
  const [serviceFilter, setServiceFilter] = useState('all');

  useEffect(() => {
    if (!activeProjectId) return;
    if (incidentId) {
      apiRequest<{ metrics: MetricSeries[] }>(`/api/incidents/${incidentId}/evidence`)
        .then((r) => setMetrics(r.metrics))
        .catch(() => undefined);
    } else {
      apiRequest<{ metrics: MetricSeries[] }>(`/api/projects/${activeProjectId}/telemetry`)
        .then((r) => setMetrics(r.metrics))
        .catch(() => undefined);
    }
  }, [activeProjectId, incidentId, syncVersion]);

  const prom = integrations.find((i) => i.provider === 'prometheus');
  const visible = metrics.filter((m) => serviceFilter === 'all' || m.service === serviceFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Metrics Explorer</h1>
          <p className="text-xs text-slate-600">
            Prometheus-compatible time-series analysis comparing before, during, and after incident windows.
          </p>
        </div>
        <div className="text-xs text-slate-600">
          Prometheus status: <strong>{(prom?.connectionStatus || '').replace(/_/g, ' ') || 'not connected'}</strong>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-600">Filter service:</span>
        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          className="border border-slate-200 rounded px-2.5 py-1.5 bg-white"
        >
          <option value="all">All Services</option>
          {Array.from(new Set(metrics.map((m) => m.service))).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {(visible || []).length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
          No metric time-series recorded for this incident/filter. Connect Prometheus or select an incident with telemetry.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visible.map((series) => (
            <MetricSeriesChart key={series.seriesId} series={series} />
          ))}
        </div>
      )}
    </div>
  );
};

export const TraceExplorerPage: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const { activeProjectId, syncVersion } = useWorkspace();
  const [traces, setTraces] = useState<TraceSpan[]>([]);
  const [selectedSpan, setSelectedSpan] = useState<TraceSpan | null>(null);

  useEffect(() => {
    if (!activeProjectId) return;
    if (incidentId) {
      apiRequest<{ traces: TraceSpan[] }>(`/api/incidents/${incidentId}/evidence`)
        .then((r) => setTraces(r?.traces || []))
        .catch(() => setTraces([]));
    } else {
      apiRequest<{ traces: TraceSpan[] }>(`/api/projects/${activeProjectId}/telemetry`)
        .then((r) => setTraces(r?.traces || []))
        .catch(() => setTraces([]));
    }
  }, [activeProjectId, incidentId, syncVersion]);

  const safeTraces = traces || [];
  const maxDuration = Math.max(...safeTraces.map((t) => (t.startTimeMs || 0) + (t.durationMs || 0)), 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Distributed Trace Waterfall</h1>
        <p className="text-xs text-slate-600">
          OpenTelemetry-compatible parent-child spans, durations, downstream dependencies, and error events.
        </p>
      </div>

      {safeTraces.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
          No distributed trace spans captured for this incident (telemetry instrumentation may be disabled).
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          {traces.map((span) => {
            const leftPct = (span.startTimeMs / maxDuration) * 100;
            const widthPct = Math.max((span.durationMs / maxDuration) * 100, 3);
            const barColor =
              span.status === 'error' ? 'bg-red-600' : span.status === 'slow' ? 'bg-amber-500' : 'bg-emerald-600';
            return (
              <button
                key={span.spanId}
                onClick={() => setSelectedSpan(span)}
                className="w-full text-left border border-slate-100 rounded p-3 hover:bg-slate-50"
              >
                <div className="flex flex-wrap justify-between text-xs mb-1.5">
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{span.serviceName}</span>{' '}
                    <span className="text-slate-600">· {span.operationName}</span>
                    {span.parentSpanId && (
                      <span className="ml-2 text-[11px] font-mono text-slate-400">parent:{span.parentSpanId}</span>
                    )}
                  </div>
                  <div className="font-mono text-slate-700 tabular-nums">
                    {span.durationMs}ms · <span className="uppercase">{span.status}</span>
                  </div>
                </div>
                <div className="w-full h-3 bg-slate-100 rounded relative overflow-hidden">
                  <div
                    className={`h-full rounded ${barColor}`}
                    style={{ marginLeft: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selectedSpan && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs space-y-2">
          <div className="flex justify-between">
            <h3 className="font-semibold text-slate-900">Span Detail: {selectedSpan.spanId}</h3>
            <button onClick={() => setSelectedSpan(null)} className="underline text-slate-500">Close</button>
          </div>
          <div className="font-mono text-slate-600">
            Trace: {selectedSpan.traceId} · Downstream: {selectedSpan.downstreamDependency || 'none'}
          </div>
          <div>
            <strong>Events:</strong> {(selectedSpan.events || []).join(' | ') || 'None'}
          </div>
        </div>
      )}
    </div>
  );
};

export const DeploymentHistoryPage: React.FC = () => {
  const { activeProjectId, syncVersion } = useWorkspace();
  const [deployments, setDeployments] = useState<DeploymentRecord[]>([]);

  useEffect(() => {
    if (!activeProjectId) return;
    apiRequest<{ deployments: DeploymentRecord[] }>(`/api/projects/${activeProjectId}/telemetry`)
      .then((r) => setDeployments(r.deployments))
      .catch(() => undefined);
  }, [activeProjectId, syncVersion]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Deployment & Code-Change Correlation</h1>
        <p className="text-xs text-slate-600">
          Note: A deployment occurring prior to an incident establishes a timing correlation, not automatic proof of causation.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {deployments.map((d) => (
          <div key={d.deploymentId} className="p-4 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900">
                {d.serviceName} · <span className="font-mono">{d.version}</span> ({d.commitId})
              </div>
              <div className="font-mono text-slate-500">
                {d.deployedAt} · {d.environment} · {d.status}
              </div>
            </div>
            <div className="text-slate-800">{d.commitMessage} — by {d.author}</div>
            <div className="font-mono text-[11px] text-slate-600">
              Changed files: {(d.changedFiles || []).join(', ')}
            </div>
            {d.correlationNote && (
              <div className="mt-1 p-2 bg-slate-50 border border-slate-200 rounded text-slate-700">
                <strong>Correlation analysis:</strong> {d.correlationNote}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
