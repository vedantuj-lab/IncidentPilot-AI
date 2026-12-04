import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getAuthToken } from '../lib/apiClient';
import type {
  DeploymentRecord,
  Hypothesis,
  Incident,
  IntegrationConfig,
  LogRecord,
  MetricSeries,
  NotificationItem,
  Project,
  RealtimeEvent,
  RemediationProposal,
  ReproductionRun,
  Service,
  ServiceDependency,
  TestRun,
  TraceSpan,
  UserRole,
  VerificationResult,
} from '../types/incidentpilot';
import { useAuth } from './AuthContext';

export interface TeamMemberSummary {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  title?: string;
  active: boolean;
}

interface OverviewDataResponse {
  projects: Project[];
  services: Service[];
  dependencies: ServiceDependency[];
  incidents: Incident[];
  deployments: DeploymentRecord[];
  logs: LogRecord[];
  traces: TraceSpan[];
  metrics: MetricSeries[];
  hypotheses: Hypothesis[];
  remediations: RemediationProposal[];
  reproductions: ReproductionRun[];
  testRuns: TestRun[];
  verifications: VerificationResult[];
  teamMembers: TeamMemberSummary[];
}

interface WorkspaceContextValue {
  projects: Project[];
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  activeProject: Project | undefined;
  services: Service[];
  allServices: Service[];
  dependencies: ServiceDependency[];
  allDependencies: ServiceDependency[];
  incidents: Incident[];
  allIncidents: Incident[];
  deployments: DeploymentRecord[];
  logs: LogRecord[];
  traces: TraceSpan[];
  metrics: MetricSeries[];
  hypotheses: Hypothesis[];
  remediations: RemediationProposal[];
  reproductions: ReproductionRun[];
  testRuns: TestRun[];
  verifications: VerificationResult[];
  teamMembers: TeamMemberSummary[];
  notifications: NotificationItem[];
  integrations: IntegrationConfig[];
  unreadCount: number;
  connectedModeCount: number;
  isSampleMode: boolean;
  loading: boolean;
  workspaceError: string | null;
  syncVersion: number;
  lastRealtimeEvent: RealtimeEvent | null;
  refreshWorkspace: (opts?: { silent?: boolean }) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [allServices, setAllServices] = useState<Service[]>([]);
  const [allDependencies, setAllDependencies] = useState<ServiceDependency[]>([]);
  const [allIncidents, setAllIncidents] = useState<Incident[]>([]);
  const [deployments, setDeployments] = useState<DeploymentRecord[]>([]);
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [traces, setTraces] = useState<TraceSpan[]>([]);
  const [metrics, setMetrics] = useState<MetricSeries[]>([]);
  const [hypotheses, setHypotheses] = useState<Hypothesis[]>([]);
  const [remediations, setRemediations] = useState<RemediationProposal[]>([]);
  const [reproductions, setReproductions] = useState<ReproductionRun[]>([]);
  const [testRuns, setTestRuns] = useState<TestRun[]>([]);
  const [verifications, setVerifications] = useState<VerificationResult[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<RealtimeEvent | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshWorkspace = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (!opts?.silent) {
        setLoading(true);
      }
      setWorkspaceError(null);
      try {
        const [overviewRes, notifRes, intRes] = await Promise.all([
          apiRequest<OverviewDataResponse>('/api/workspace/overview-data'),
          apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
          apiRequest<{ integrations: IntegrationConfig[] }>('/api/integrations'),
        ]);

        setProjects(overviewRes.projects);
        setAllServices(overviewRes.services);
        setAllDependencies(overviewRes.dependencies);
        setAllIncidents(overviewRes.incidents);
        setDeployments(overviewRes.deployments);
        setLogs(overviewRes.logs);
        setTraces(overviewRes.traces);
        setMetrics(overviewRes.metrics);
        setHypotheses(overviewRes.hypotheses);
        setRemediations(overviewRes.remediations);
        setReproductions(overviewRes.reproductions);
        setTestRuns(overviewRes.testRuns);
        setVerifications(overviewRes.verifications);
        setTeamMembers(overviewRes.teamMembers);
        setNotifications(notifRes.notifications);
        setIntegrations(intRes.integrations);
        setSyncVersion((v) => v + 1);

        setActiveProjectId((prev) =>
          prev && overviewRes.projects.some((p) => p.projectId === prev)
            ? prev
            : overviewRes.projects[0]?.projectId || ''
        );
      } catch (err) {
        setWorkspaceError(err instanceof Error ? err.message : 'Failed to load workspace data.');
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [user]
  );

  useEffect(() => {
    if (user) {
      void refreshWorkspace();
    } else {
      setProjects([]);
      setAllServices([]);
      setAllDependencies([]);
      setAllIncidents([]);
      setDeployments([]);
      setLogs([]);
      setTraces([]);
      setMetrics([]);
      setHypotheses([]);
      setRemediations([]);
      setReproductions([]);
      setTestRuns([]);
      setVerifications([]);
      setTeamMembers([]);
      setNotifications([]);
      setIntegrations([]);
      setActiveProjectId('');
      setLastRealtimeEvent(null);
    }
  }, [user, refreshWorkspace]);

  // Real-time Server-Sent Events subscription using Authorization Bearer header (no tokens in URL)
  useEffect(() => {
    if (!user) return;
    const token = getAuthToken();
    if (!token) return;

    let cancelled = false;
    let activeController: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectStream = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      try {
        const res = await fetch('/api/events/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: activeController.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE stream returned ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith(':')) continue;
              if (line.startsWith('event:')) {
                eventName = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice('data:'.length).trim());
              }
            }
            if (eventName === 'connected' || dataLines.length === 0) continue;
            try {
              const evt = JSON.parse(dataLines.join('\n')) as RealtimeEvent;
              setLastRealtimeEvent(evt);
              if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
              refreshTimerRef.current = setTimeout(() => {
                void refreshWorkspace({ silent: true });
              }, 120);
            } catch {
              // Ignore non-JSON frames
            }
          }
        }
      } catch {
        // Reconnect silently on transient drop unless unmounted/logged out
      }

      if (!cancelled) {
        reconnectTimer = setTimeout(() => {
          void connectStream();
        }, 3000);
      }
    };

    void connectStream();

    return () => {
      cancelled = true;
      if (activeController) activeController.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [user, refreshWorkspace]);

  const services = useMemo(
    () => (activeProjectId ? allServices.filter((s) => s.projectId === activeProjectId) : allServices),
    [allServices, activeProjectId]
  );

  const dependencies = useMemo(
    () =>
      activeProjectId
        ? allDependencies.filter((d) => d.projectId === activeProjectId)
        : allDependencies,
    [allDependencies, activeProjectId]
  );

  const incidents = allIncidents;
  const activeProject = projects.find((p) => p.projectId === activeProjectId);
  const unreadCount = notifications.filter((n) => !n.readStatus).length;
  const connectedModeCount = integrations.filter((i) => i.connectionStatus === 'connected').length;
  const isSampleMode = Boolean(activeProject?.isSampleData) || connectedModeCount === 0;

  return (
    <WorkspaceContext.Provider
      value={{
        projects,
        activeProjectId,
        setActiveProjectId,
        activeProject,
        services,
        allServices,
        dependencies,
        allDependencies,
        incidents,
        allIncidents,
        deployments,
        logs,
        traces,
        metrics,
        hypotheses,
        remediations,
        reproductions,
        testRuns,
        verifications,
        teamMembers,
        notifications,
        integrations,
        unreadCount,
        connectedModeCount,
        isSampleMode,
        loading,
        workspaceError,
        syncVersion,
        lastRealtimeEvent,
        refreshWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
