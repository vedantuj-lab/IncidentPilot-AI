export type UserRole =
  | 'administrator'
  | 'engineering_manager'
  | 'engineer';

export type Permission =
  | 'platform:admin'
  | 'users:manage'
  | 'projects:create'
  | 'projects:manage'
  | 'services:register'
  | 'services:manage'
  | 'incidents:create'
  | 'incidents:edit'
  | 'incidents:assign'
  | 'investigations:start'
  | 'reproduction:run'
  | 'remediation:propose'
  | 'remediation:approve'
  | 'tests:run'
  | 'verification:run'
  | 'integrations:manage'
  | 'audit:view'
  | 'reports:export'
  | 'code:review'
  | 'infra:simulate'
  | 'deployments:approve';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low' | 'informational';

export type IncidentStatus =
  | 'new'
  | 'investigating'
  | 'evidence_collection'
  | 'root_cause_identified'
  | 'reproduction_in_progress'
  | 'remediation_proposed'
  | 'awaiting_approval'
  | 'testing'
  | 'recovery_verification'
  | 'resolved_and_verified'
  | 'partially_recovered'
  | 'recovery_failed'
  | 'regression_detected'
  | 'inconclusive';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient_evidence';

export type ServiceType =
  | 'frontend'
  | 'api_gateway'
  | 'backend_api'
  | 'auth_service'
  | 'payment_service'
  | 'database'
  | 'queue_messaging'
  | 'microservice'
  | 'external_dependency';

export type ServiceHealthStatus =
  | 'healthy'
  | 'degraded'
  | 'unavailable'
  | 'insufficient_telemetry'
  | 'disabled';

export type EnvironmentType = 'production' | 'staging' | 'sandbox' | 'development';

export type ReproductionStatus =
  | 'not_started'
  | 'preparing_environment'
  | 'running'
  | 'failure_reproduced'
  | 'failure_not_reproduced'
  | 'execution_failed'
  | 'inconclusive';

export type RemediationType =
  | 'code_correction'
  | 'configuration_correction'
  | 'dependency_correction'
  | 'query_optimisation'
  | 'timeout_adjustment'
  | 'connection_pool_correction'
  | 'resource_configuration'
  | 'service_level_action';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'changes_requested';

export type VerificationStatus =
  | 'resolved_and_verified'
  | 'partially_recovered'
  | 'recovery_failed'
  | 'regression_detected'
  | 'inconclusive'
  | 'awaiting_approval';

export type IntegrationStatus =
  | 'connected'
  | 'not_connected'
  | 'configuration_required'
  | 'authentication_failed'
  | 'unavailable'
  | 'error';

export interface UserPreferences {
  emailAlerts: boolean;
  compactTables: boolean;
  defaultEnvironment: EnvironmentType;
  digestFrequency: 'realtime' | 'hourly' | 'daily';
}

export interface UserAccount {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  title?: string;
  customPermissions?: Permission[];
  active?: boolean;
  lastLoginAt?: string;
  organizationId?: string;
  preferences?: UserPreferences;
  authSource: 'google_firebase' | 'local_credentials' | 'sample_role';
  isSampleUser?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  organizationId: string;
  name: string;
  slug: string;
  plan: 'Enterprise' | 'Growth' | 'Sandbox Demo';
  ownerUserId: string;
  memberIds: string[];
  workspaceIds: string[];
  monthlyQuotaInvestigations: number;
  usedInvestigations: number;
  storageUsedGb: number;
  storageLimitGb: number;
  isSampleData: boolean;
  createdAt: string;
}

export interface ProjectMember {
  userId: string;
  projectId: string;
  name: string;
  email: string;
  role: UserRole;
  addedAt: string;
}

export interface ProjectInvitation {
  invitationId: string;
  projectId: string;
  email: string;
  role: UserRole;
  invitedBy: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
}

export interface Project {
  projectId: string;
  organizationId?: string;
  projectName: string;
  description: string;
  ownerId: string;
  status: 'active' | 'archived';
  environments: EnvironmentType[];
  isSampleData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  serviceId: string;
  projectId: string;
  serviceName: string;
  description: string;
  serviceType: ServiceType;
  environment: EnvironmentType;
  healthStatus: ServiceHealthStatus;
  repositoryRef?: string;
  monitoringEnabled: boolean;
  lastObservedAt: string;
  isSampleData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceDependency {
  dependencyId: string;
  projectId: string;
  sourceServiceId: string;
  targetServiceId: string;
  relationshipType: 'http_sync' | 'grpc' | 'sql_query' | 'async_queue' | 'auth_token';
  createdAt: string;
}

export interface Incident {
  incidentId: string;
  projectId: string;
  serviceId: string;
  scenarioId?: string;
  incidentType?: string;
  priority?: 'P1' | 'P2' | 'P3' | 'P4';
  slaTargetMinutes?: number;
  slaStatus?: 'within_sla' | 'at_risk' | 'breached';
  deadlineAt?: string;
  responseTimeMinutes?: number;
  resolutionTimeMinutes?: number;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: string;
  assignedUserId?: string;
  environment: EnvironmentType;
  detectedAt: string;
  timeWindowStart: string;
  timeWindowEnd: string;
  isSampleData: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LogRecord {
  logId: string;
  projectId: string;
  incidentId?: string;
  timestamp: string;
  service: string;
  level: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';
  message: string;
  traceId?: string;
  environment: EnvironmentType;
  fingerprint?: string;
  attributes?: Record<string, string | number | boolean>;
  isSampleData: boolean;
}

export interface MetricPoint {
  timestamp: string;
  value: number;
  phase: 'before' | 'during' | 'after';
  isAnomaly?: boolean;
}

export interface MetricSeries {
  seriesId: string;
  projectId: string;
  incidentId?: string;
  service: string;
  metricName:
    | 'cpu_utilization_pct'
    | 'memory_usage_mb'
    | 'request_rate_rps'
    | 'error_rate_pct'
    | 'latency_p95_ms'
    | 'db_connections_active'
    | 'queue_lag_messages'
    | 'availability_pct';
  unit: string;
  threshold: number;
  points: MetricPoint[];
  isSampleData: boolean;
}

export interface TraceSpan {
  spanId: string;
  traceId: string;
  parentSpanId?: string;
  projectId: string;
  incidentId?: string;
  serviceName: string;
  operationName: string;
  startTimeMs: number;
  durationMs: number;
  status: 'ok' | 'error' | 'slow';
  downstreamDependency?: string;
  events: string[];
  isSampleData: boolean;
}

export interface DeploymentRecord {
  deploymentId: string;
  projectId: string;
  serviceId: string;
  serviceName: string;
  commitId: string;
  commitMessage: string;
  author: string;
  changedFiles: string[];
  deployedAt: string;
  environment: EnvironmentType;
  version: string;
  status: 'succeeded' | 'rolled_back' | 'failed';
  correlationNote?: string;
  isSampleData: boolean;
}

export interface Hypothesis {
  hypothesisId: string;
  incidentId: string;
  projectId: string;
  title: string;
  explanation: string;
  affectedService: string;
  supportingEvidence: string[];
  contradictoryEvidence: string[];
  evidenceReferences: string[];
  confidenceLevel: ConfidenceLevel;
  confidenceExplanation: string;
  recommendedNextStep: string;
  status: 'active' | 'confirmed' | 'refuted' | 'inconclusive';
  rank: number;
  createdAt: string;
}

export interface InvestigationStep {
  stepId: string;
  incidentId: string;
  projectId: string;
  action: string;
  toolUsed: string;
  result: string;
  status: 'completed' | 'failed' | 'skipped' | 'running';
  startedAt: string;
  completedAt?: string;
}

export interface InvestigationRun {
  investigationId: string;
  incidentId: string;
  projectId: string;
  mode: 'live_ai' | 'sample_simulation';
  provider: string;
  model: string;
  overallResult:
    | 'probable_root_cause_identified'
    | 'inconclusive_insufficient_evidence'
    | 'provider_error';
  summary: string;
  inspectedSources: string[];
  unavailableSources: string[];
  assumptions: string[];
  limitations: string[];
  durationMs: number;
  createdBy: string;
  createdAt: string;
}

export interface ReproductionScenario {
  scenarioId: string;
  title: string;
  category: string;
  description: string;
  groundTruthCause: string;
  expectedSymptoms: string[];
  reproductionSteps: string[];
  expectedRemediation: string;
  expectedRecoveryConditions: string[];
  isSynthetic: boolean;
}

export interface ReproductionRun {
  runId: string;
  incidentId: string;
  projectId: string;
  scenarioId: string;
  environment: 'docker_container' | 'isolated_local_runner';
  configuration: {
    timeoutMs: number;
    memoryLimitMb: number;
    cpuLimit: string;
    networkPolicy: 'isolated_no_egress' | 'loopback_only';
  };
  commands: string[];
  outputLog: string;
  resultStatus: ReproductionStatus;
  failureReason?: string;
  isSimulated: boolean;
  startedAt: string;
  completedAt: string;
}

export interface RemediationProposal {
  remediationId: string;
  incidentId: string;
  projectId: string;
  hypothesisId: string;
  remediationType: RemediationType;
  title: string;
  description: string;
  explanation: string;
  expectedResult: string;
  sideEffects: string[];
  riskLevel: 'low' | 'medium' | 'high';
  filePath?: string;
  originalCode?: string;
  proposedCode?: string;
  testRequirements: string[];
  approvalStatus: ApprovalStatus;
  approvedBy?: string;
  approvalComment?: string;
  approvalHistory: Array<{
    actorId: string;
    actorName: string;
    decision: ApprovalStatus;
    comment: string;
    timestamp: string;
  }>;
  mode: 'live_ai' | 'sample_simulation' | 'manual';
  createdAt: string;
  updatedAt: string;
}

export interface TestRun {
  testRunId: string;
  remediationId: string;
  incidentId: string;
  projectId: string;
  testName: string;
  testType: 'unit' | 'integration' | 'regression' | 'api_check' | 'health_check' | 'reproduction_scenario';
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  environment: string;
  outputLog: string;
  errorOutput?: string;
  executedAt: string;
}

export interface VerificationResult {
  verificationId: string;
  incidentId: string;
  projectId: string;
  remediationId?: string;
  resultStatus: VerificationStatus;
  beforeMetrics: {
    errorRatePct: number | null;
    latencyP95Ms: number | null;
    availabilityPct: number | null;
    failedRequests: number | null;
    dbConnectionsActive: number | null;
  };
  afterMetrics: {
    errorRatePct: number | null;
    latencyP95Ms: number | null;
    availabilityPct: number | null;
    failedRequests: number | null;
    dbConnectionsActive: number | null;
  };
  checks: Array<{
    checkName: string;
    passed: boolean;
    detail: string;
  }>;
  regressionDetected: boolean;
  remainingRisks: string[];
  summary: string;
  verifiedBy: string;
  verifiedAt: string;
}

export interface IncidentComment {
  commentId: string;
  incidentId: string;
  projectId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  body: string;
  createdAt: string;
}

export interface NotificationItem {
  notificationId: string;
  userId: string;
  projectId?: string;
  incidentId?: string;
  type: string;
  message: string;
  readStatus: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  auditId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  projectId?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  timestamp: string;
}

export interface IntegrationConfig {
  integrationId: string;
  projectId: string;
  provider: 'opentelemetry' | 'prometheus' | 'docker' | 'github' | 'loghub' | 'otel_demo' | 'litmuschaos' | 'gemini_ai';
  name: string;
  description: string;
  endpointOrRepo?: string;
  connectionStatus: IntegrationStatus;
  configurationStatus: 'configured' | 'missing_credentials' | 'optional_dataset';
  capabilities: string[];
  requiredPermissions: string[];
  lastCheckedAt?: string;
  lastError?: string;
}

export interface SafetyPolicy {
  maxExecutionDurationMs: number;
  maxMemoryMb: number;
  maxCpuLimit: string;
  networkPolicy: 'isolated_no_egress' | 'loopback_only';
  requireHumanApprovalForPatches: boolean;
  allowAutoProductionDeploy: false;
  allowedCommands: string[];
  maxInvestigationsPerHour: number;
}

export interface AiConfiguration {
  provider: 'gemini' | 'sample_simulation';
  model: string;
  confidenceThreshold: number;
  maxHypothesesPerRun: number;
  dailyTokenBudget: number;
  tokensUsedToday: number;
  autoCorrelateDeployments: boolean;
  requireEvidenceCitations: boolean;
}

export interface SecurityEvent {
  eventId: string;
  timestamp: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: 'auth_failure' | 'rbac_denied' | 'ssrf_blocked' | 'permission_change' | 'portal_mismatch' | 'token_revoked';
  actorEmail: string;
  sourceIp: string;
  outcome: 'blocked' | 'flagged' | 'audited';
  summary: string;
}

export interface ContainerMetric {
  containerId: string;
  projectId: string;
  serviceId: string;
  serviceName: string;
  podName: string;
  nodeName: string;
  environment: EnvironmentType;
  status: 'running' | 'crash_loop' | 'oom_killed' | 'degraded';
  restarts: number;
  cpuPct: number;
  memoryMb: number;
  memoryLimitMb: number;
  diskPct: number;
  networkRxMbps: number;
  networkTxMbps: number;
  uptimeHours: number;
  lastEvent: string;
}

export interface IncidentReport {
  generatedAt: string;
  isSampleData: boolean;
  incident: Incident;
  project: Project;
  affectedService?: Service;
  timeline: InvestigationStep[];
  hypotheses: Hypothesis[];
  reproductions: ReproductionRun[];
  remediations: RemediationProposal[];
  testRuns: TestRun[];
  verification?: VerificationResult;
  remainingRisks: string[];
  finalStatus: IncidentStatus;
}

export interface RealtimeEvent {
  eventId: string;
  type: string;
  projectId?: string;
  incidentId?: string;
  entityId?: string;
  resourceId?: string;
  actorId: string;
  actorName: string;
  actorRole?: UserRole;
  summary: string;
  timestamp: string;
}
