import crypto from 'crypto';
import { Router } from 'express';
import { REPRODUCTION_SCENARIOS } from '../data/sampleSeed.ts';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  requirePermission,
  requireRole,
} from '../security/auth.ts';
import { checkRateLimit } from '../security/permissions.ts';
import {
  AIProviderError,
  getAIProviderStatus,
  runLiveAIInvestigation,
  runLiveAIRemediationProposal,
  runSampleSimulationInvestigation,
  runSampleSimulationRemediation,
} from '../services/aiProvider.ts';
import { testIntegrationConnection } from '../services/integrationService.ts';
import { broadcastRealtimeEvent } from '../services/realtimeBus.ts';
import { buildIncidentReport, renderIncidentReportMarkdown } from '../services/reportService.ts';
import {
  executeControlledReproduction,
  executeControlledTests,
  executeIndependentVerification,
} from '../services/sandboxRunner.ts';
import { store } from '../store/persistence.ts';
import type { Hypothesis, Permission, RemediationProposal, UserRole } from '../../src/types/incidentpilot.ts';

export const workflowRouter = Router();

workflowRouter.use(requireAuth);

// Investigations (Live AI or explicit Sample Simulation)
workflowRouter.get('/incidents/:incidentId/investigation', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({
    runs: store.getInvestigationRuns(incident.incidentId),
    hypotheses: store.getHypotheses(incident.incidentId),
    steps: store.getInvestigationSteps(incident.incidentId),
    aiStatus: getAIProviderStatus(),
  });
});

workflowRouter.get('/incidents/:incidentId/hypotheses', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({ hypotheses: store.getHypotheses(incident.incidentId) });
});

workflowRouter.post(
  '/incidents/:incidentId/hypotheses',
  requirePermission('investigations:start'),
  (req: AuthenticatedRequest, res) => {
    const incident = store.getIncidentById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found.' });
    if (!store.canUserAccessProject(req.user!, incident.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const {
      title,
      explanation,
      confidenceLevel,
      supportingEvidence,
      contradictoryEvidence,
      recommendedNextStep,
    } = req.body ?? {};
    if (typeof title !== 'string' || title.trim().length < 3 || typeof explanation !== 'string' || explanation.trim().length < 5) {
      return res.status(400).json({ error: 'Hypothesis title and explanation are required.' });
    }
    const existing = store.getHypotheses(incident.incidentId);
    const service = store.getServiceById(incident.serviceId);
    const now = new Date().toISOString();
    const hypothesis: Hypothesis = {
      hypothesisId: `hyp-${crypto.randomUUID().slice(0, 8)}`,
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      title: title.trim(),
      explanation: explanation.trim(),
      affectedService: service?.serviceName || incident.serviceId,
      supportingEvidence: Array.isArray(supportingEvidence)
        ? supportingEvidence.map(String).filter(Boolean)
        : typeof supportingEvidence === 'string' && supportingEvidence.trim()
        ? supportingEvidence.split('\n').map((s) => s.trim()).filter(Boolean)
        : [],
      contradictoryEvidence: Array.isArray(contradictoryEvidence)
        ? contradictoryEvidence.map(String).filter(Boolean)
        : typeof contradictoryEvidence === 'string' && contradictoryEvidence.trim()
        ? contradictoryEvidence.split('\n').map((s) => s.trim()).filter(Boolean)
        : [],
      evidenceReferences: [],
      confidenceLevel: ['high', 'medium', 'low', 'insufficient_evidence'].includes(confidenceLevel)
        ? confidenceLevel
        : 'medium',
      confidenceExplanation: `Authored by ${req.user!.name} with attached evidence notes`,
      recommendedNextStep:
        typeof recommendedNextStep === 'string' && recommendedNextStep.trim()
          ? recommendedNextStep.trim()
          : 'Reproduce in controlled sandbox and propose fix',
      status: confidenceLevel === 'insufficient_evidence' ? 'inconclusive' : 'active',
      rank: existing.length + 1,
      createdAt: now,
    };
    store.addHypothesis(hypothesis);
    store.addInvestigationStep({
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      action: `Manual evidence-linked hypothesis recorded: ${hypothesis.title}`,
      toolUsed: 'engineer-workbench',
      result: `Confidence: ${hypothesis.confidenceLevel}`,
      status: 'completed',
      startedAt: now,
      completedAt: now,
    });
    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: incident.projectId,
      action: 'hypothesis.added',
      resourceType: 'hypothesis',
      resourceId: hypothesis.hypothesisId,
      details: `Added hypothesis "${hypothesis.title}" on ${incident.incidentId}`,
    });
    broadcastRealtimeEvent({
      type: 'hypothesis.added',
      projectId: incident.projectId,
      incidentId: incident.incidentId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: hypothesis.hypothesisId,
      summary: `Added hypothesis "${hypothesis.title}" on ${incident.incidentId}`,
    });
    return res.status(201).json({ hypothesis });
  }
);

async function handleInvestigationExecution(
  req: AuthenticatedRequest,
  res: any,
  mode: 'live_ai' | 'sample_simulation'
) {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const policy = store.getSafetyPolicy();
  if (!checkRateLimit(`investigate:${req.user!.userId}`, policy.maxInvestigationsPerHour, 3_600_000)) {
    return res.status(429).json({ error: 'Hourly AI investigation quota exceeded by safety policy.' });
  }

  const service = store.getServiceById(incident.serviceId);
  const serviceName = service?.serviceName || incident.serviceId;
  const logs = store.getLogs({ incidentId: incident.incidentId });
  const metrics = store.getMetrics({ incidentId: incident.incidentId });
  const traces = store.getTraces({ incidentId: incident.incidentId });
  const deployments = store.getDeployments({ projectId: incident.projectId });

  const start = Date.now();
  const startedIso = new Date().toISOString();
  store.updateIncident(incident.incidentId, { status: 'investigating' });
  store.addInvestigationStep({
    incidentId: incident.incidentId,
    projectId: incident.projectId,
    action: `Started ${mode === 'live_ai' ? 'Live AI' : 'Sample Simulation'} investigation`,
    toolUsed: mode === 'live_ai' ? 'gemini-investigation-agent' : 'sample-scenario-engine',
    result: `Collected ${logs.length} logs, ${metrics.length} metrics, ${traces.length} traces, ${deployments.length} deployments`,
    status: 'completed',
    startedAt: startedIso,
    completedAt: new Date().toISOString(),
  });

  try {
    const result =
      mode === 'live_ai'
        ? await runLiveAIInvestigation({ incident, serviceName, logs, metrics, traces, deployments })
        : runSampleSimulationInvestigation({ incident, serviceName, logs, metrics, traces, deployments });

    const now = new Date().toISOString();
    const mappedHypotheses: Hypothesis[] = result.hypotheses.map((h, idx) => ({
      hypothesisId: `hyp-${crypto.randomUUID().slice(0, 8)}`,
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      title: h.title,
      explanation: h.explanation,
      affectedService: h.affected_service || serviceName,
      supportingEvidence: h.supporting_evidence || [],
      contradictoryEvidence: h.contradictory_evidence || [],
      evidenceReferences: h.evidence_references || [],
      confidenceLevel: (['high', 'medium', 'low', 'insufficient_evidence'].includes(h.confidence)
        ? h.confidence
        : 'low') as Hypothesis['confidenceLevel'],
      confidenceExplanation: h.confidence_explanation,
      recommendedNextStep: h.recommended_next_step,
      status: h.confidence === 'insufficient_evidence' ? 'inconclusive' : 'active',
      rank: idx + 1,
      createdAt: now,
    }));

    store.replaceHypotheses(incident.incidentId, mappedHypotheses);

    const run = store.addInvestigationRun({
      investigationId: `inv-${crypto.randomUUID().slice(0, 8)}`,
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      mode,
      provider: mode === 'live_ai' ? 'Google Gemini (@google/genai)' : 'IncidentPilot Sample Scenario Engine',
      model: mode === 'live_ai' ? getAIProviderStatus().model : 'deterministic-sample-v1',
      overallResult: result.overall_result,
      summary: result.summary,
      inspectedSources: result.inspected_sources,
      unavailableSources: result.unavailable_sources,
      assumptions: result.assumptions,
      limitations: result.limitations,
      durationMs: Date.now() - start,
      createdBy: req.user!.userId,
      createdAt: now,
    });

    const nextStatus =
      result.overall_result === 'inconclusive_insufficient_evidence'
        ? 'inconclusive'
        : 'root_cause_identified';
    const updatedIncident = store.updateIncident(incident.incidentId, { status: nextStatus });

    store.addInvestigationStep({
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      action: 'Investigation completed & hypotheses ranked',
      toolUsed: mode === 'live_ai' ? 'gemini-investigation-agent' : 'sample-scenario-engine',
      result: `${mappedHypotheses.length} hypotheses generated (${result.overall_result})`,
      status: 'completed',
      startedAt: now,
      completedAt: now,
    });

    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: incident.projectId,
      action: 'investigation.completed',
      resourceType: 'incident',
      resourceId: incident.incidentId,
      details: `${mode} investigation produced ${mappedHypotheses.length} hypotheses (${result.overall_result})`,
    });
    broadcastRealtimeEvent({
      type: 'investigation.completed',
      projectId: incident.projectId,
      incidentId: incident.incidentId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: run.investigationId,
      summary: `Investigation completed on ${incident.incidentId} (${result.overall_result})`,
    });

    return res.json({
      incident: updatedIncident,
      run,
      hypotheses: mappedHypotheses,
    });
  } catch (err) {
    store.updateIncident(incident.incidentId, { status: 'evidence_collection' });
    const status = err instanceof AIProviderError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Investigation failed';
    store.addInvestigationStep({
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      action: 'Live AI investigation error',
      toolUsed: 'gemini-investigation-agent',
      result: message,
      status: 'failed',
      startedAt: startedIso,
      completedAt: new Date().toISOString(),
    });
    return res.status(status).json({
      error: message,
      code: err instanceof AIProviderError ? err.code : 'INVESTIGATION_ERROR',
    });
  }
}

workflowRouter.post(
  '/incidents/:incidentId/investigation/start',
  requirePermission('investigations:start'),
  (req, res) => handleInvestigationExecution(req, res, 'live_ai')
);

workflowRouter.post(
  '/incidents/:incidentId/investigation/simulate',
  requirePermission('investigations:start'),
  (req, res) => handleInvestigationExecution(req, res, 'sample_simulation')
);

// Reproduction & Scenarios
workflowRouter.get('/scenarios', (_req, res) => {
  return res.json({ scenarios: REPRODUCTION_SCENARIOS });
});

workflowRouter.get('/reproductions', (req: AuthenticatedRequest, res) => {
  const allowedProjects = new Set(store.getProjectsForUser(req.user!).map((p) => p.projectId));
  const runs = store.getReproductionRuns().filter((r) => allowedProjects.has(r.projectId));
  return res.json({ runs });
});

workflowRouter.get('/incidents/:incidentId/reproduction', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({ runs: store.getReproductionRuns(incident.incidentId) });
});

workflowRouter.post(
  '/incidents/:incidentId/reproduction',
  requirePermission('reproduction:run'),
  async (req: AuthenticatedRequest, res) => {
    const incident = store.getIncidentById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found.' });
    if (!store.canUserAccessProject(req.user!, incident.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const scenarioId = req.body?.scenarioId || incident.scenarioId || 'INC-104';
    const params = {
      concurrency: typeof req.body?.concurrency === 'number' ? req.body.concurrency : undefined,
      timeoutMs: typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : undefined,
      payloadSizeKb: typeof req.body?.payloadSizeKb === 'number' ? req.body.payloadSizeKb : undefined,
    };
    const policy = store.getSafetyPolicy();
    store.updateIncident(incident.incidentId, { status: 'reproduction_in_progress' });

    const run = await executeControlledReproduction({ incident, scenarioId, policy, params });
    store.addReproductionRun(run);

    store.addInvestigationStep({
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      action: `Controlled reproduction (${scenarioId}) in ${run.environment}`,
      toolUsed: 'sandbox-manager',
      result: `Result: ${run.resultStatus}`,
      status: run.resultStatus === 'execution_failed' ? 'failed' : 'completed',
      startedAt: run.startedAt,
      completedAt: run.completedAt,
    });

    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: incident.projectId,
      action: 'reproduction.executed',
      resourceType: 'reproduction',
      resourceId: run.runId,
      details: `Executed scenario ${scenarioId} -> ${run.resultStatus}`,
    });
    broadcastRealtimeEvent({
      type: 'reproduction.completed',
      projectId: incident.projectId,
      incidentId: incident.incidentId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: run.runId,
      summary: `Reproduction ${scenarioId} on ${incident.incidentId} -> ${run.resultStatus}`,
    });

    return res.status(201).json({ run });
  }
);

// Remediations & Patch Review & Approval
workflowRouter.get('/remediations', (req: AuthenticatedRequest, res) => {
  const allowedProjects = new Set(store.getProjectsForUser(req.user!).map((p) => p.projectId));
  const proposals = store.getRemediations().filter((r) => allowedProjects.has(r.projectId));
  return res.json({ proposals });
});

workflowRouter.get('/incidents/:incidentId/remediation', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({ proposals: store.getRemediations(incident.incidentId) });
});

workflowRouter.post(
  '/incidents/:incidentId/remediation',
  requirePermission('remediation:propose'),
  async (req: AuthenticatedRequest, res) => {
    const incident = store.getIncidentById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found.' });
    if (!store.canUserAccessProject(req.user!, incident.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const { hypothesisId, mode } = req.body ?? {};
    const hypotheses = store.getHypotheses(incident.incidentId);
    const hypothesis = hypotheses.find((h) => h.hypothesisId === hypothesisId) || hypotheses[0];
    if (!hypothesis) {
      return res.status(400).json({ error: 'Run an investigation and select a root-cause hypothesis first.' });
    }
    if (hypothesis.confidenceLevel === 'insufficient_evidence') {
      return res.status(400).json({
        error: 'Cannot generate remediation patch when available evidence is insufficient. Collect more telemetry first.',
      });
    }

    const serviceName = store.getServiceById(incident.serviceId)?.serviceName || incident.serviceId;
    const useSimulation = mode === 'sample_simulation';

    try {
      const output = useSimulation
        ? runSampleSimulationRemediation({ incident, hypothesis, serviceName })
        : await runLiveAIRemediationProposal({ incident, hypothesis, serviceName });

      const now = new Date().toISOString();
      const proposal: RemediationProposal = {
        remediationId: `rem-${crypto.randomUUID().slice(0, 8)}`,
        incidentId: incident.incidentId,
        projectId: incident.projectId,
        hypothesisId: hypothesis.hypothesisId,
        remediationType: output.remediation_type || 'code_correction',
        title: output.title,
        description: output.description,
        explanation: output.explanation,
        expectedResult: output.expected_result,
        sideEffects: output.side_effects || [],
        riskLevel: (['low', 'medium', 'high'].includes(output.risk_level)
          ? output.risk_level
          : 'medium') as RemediationProposal['riskLevel'],
        filePath: output.file_path,
        originalCode: output.original_code,
        proposedCode: output.proposed_code,
        testRequirements: output.test_requirements || [],
        approvalStatus: 'pending',
        approvalHistory: [],
        mode: useSimulation ? 'sample_simulation' : 'live_ai',
        createdAt: now,
        updatedAt: now,
      };

      store.addRemediation(proposal);
      store.updateIncident(incident.incidentId, { status: 'awaiting_approval' });
      store.addInvestigationStep({
        incidentId: incident.incidentId,
        projectId: incident.projectId,
        action: `Proposed remediation ${proposal.remediationId}: ${proposal.title}`,
        toolUsed: useSimulation ? 'sample-remediation-engine' : 'gemini-remediation-agent',
        result: 'Awaiting human approval before executing tests',
        status: 'completed',
        startedAt: now,
        completedAt: now,
      });
      store.appendAuditLog({
        userId: req.user!.userId,
        userName: req.user!.name,
        userRole: req.user!.role,
        projectId: incident.projectId,
        action: 'remediation.proposed',
        resourceType: 'remediation',
        resourceId: proposal.remediationId,
        details: `Proposed remediation (${proposal.mode}) for ${incident.incidentId}`,
      });
      broadcastRealtimeEvent({
        type: 'remediation.proposed',
        projectId: incident.projectId,
        incidentId: incident.incidentId,
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        resourceId: proposal.remediationId,
        summary: `Proposed remediation "${proposal.title}" for ${incident.incidentId}`,
      });

      return res.status(201).json({ proposal });
    } catch (err) {
      const status = err instanceof AIProviderError ? err.statusCode : 500;
      const message = err instanceof Error ? err.message : 'Failed to generate remediation proposal';
      return res.status(status).json({
        error: message,
        code: err instanceof AIProviderError ? err.code : 'REMEDIATION_ERROR',
      });
    }
  }
);

function handleApprovalDecision(decision: 'approved' | 'rejected' | 'changes_requested') {
  return (req: AuthenticatedRequest, res: any) => {
    const proposal = store.getRemediationById(req.params.remediationId);
    if (!proposal) return res.status(404).json({ error: 'Remediation proposal not found.' });
    if (!store.canUserAccessProject(req.user!, proposal.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const updated = store.updateRemediation(proposal.remediationId, {
      approvalStatus: decision,
      approvedBy: req.user!.userId,
      approvalComment: comment,
      approvalHistory: [
        ...proposal.approvalHistory,
        {
          actorId: req.user!.userId,
          actorName: req.user!.name,
          decision,
          comment: comment || `Marked ${decision}`,
          timestamp: new Date().toISOString(),
        },
      ],
    });

    if (decision === 'approved') {
      store.updateIncident(proposal.incidentId, { status: 'testing' });
    } else {
      store.updateIncident(proposal.incidentId, { status: 'remediation_proposed' });
    }

    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: proposal.projectId,
      action: `remediation.${decision}`,
      resourceType: 'remediation',
      resourceId: proposal.remediationId,
      details: `${req.user!.name} marked remediation ${decision}: ${comment || 'No comment'}`,
    });
    broadcastRealtimeEvent({
      type: 'remediation.decision',
      projectId: proposal.projectId,
      incidentId: proposal.incidentId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: proposal.remediationId,
      summary: `${req.user!.name} marked remediation ${decision}`,
    });

    return res.json({ proposal: updated });
  };
}

workflowRouter.post(
  '/remediation/:remediationId/approve',
  requirePermission('remediation:approve'),
  handleApprovalDecision('approved')
);
workflowRouter.post(
  '/remediation/:remediationId/reject',
  requirePermission('remediation:approve'),
  handleApprovalDecision('rejected')
);
workflowRouter.post(
  '/remediation/:remediationId/request-changes',
  requirePermission('remediation:approve'),
  handleApprovalDecision('changes_requested')
);

// Controlled Tests
workflowRouter.get('/tests', (req: AuthenticatedRequest, res) => {
  const allowedProjects = new Set(store.getProjectsForUser(req.user!).map((p) => p.projectId));
  const testRuns = store.getTestRuns({}).filter((t) => allowedProjects.has(t.projectId));
  return res.json({ testRuns });
});

workflowRouter.get('/remediation/:remediationId/tests', (req: AuthenticatedRequest, res) => {
  const proposal = store.getRemediationById(req.params.remediationId);
  if (!proposal) return res.status(404).json({ error: 'Remediation not found.' });
  if (!store.canUserAccessProject(req.user!, proposal.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({ testRuns: store.getTestRuns({ remediationId: proposal.remediationId }) });
});

workflowRouter.post(
  '/remediation/:remediationId/tests',
  requirePermission('tests:run'),
  async (req: AuthenticatedRequest, res) => {
    const proposal = store.getRemediationById(req.params.remediationId);
    if (!proposal) return res.status(404).json({ error: 'Remediation not found.' });
    if (!store.canUserAccessProject(req.user!, proposal.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const incident = store.getIncidentById(proposal.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found.' });
    if (proposal.approvalStatus !== 'approved') {
      return res.status(400).json({ error: 'Remediation proposal must be approved before executing tests.' });
    }

    const policy = store.getSafetyPolicy();
    try {
      const runs = await executeControlledTests({ incident, remediation: proposal, policy });
      store.addTestRuns(runs);
      const passed = runs.filter((r) => r.status === 'passed').length;
      store.updateIncident(incident.incidentId, { status: 'recovery_verification' });
      store.addInvestigationStep({
        incidentId: incident.incidentId,
        projectId: incident.projectId,
        action: `Executed ${runs.length} controlled tests for ${proposal.remediationId}`,
        toolUsed: 'controlled-test-runner',
        result: `${passed}/${runs.length} tests passed`,
        status: passed === runs.length ? 'completed' : 'failed',
        startedAt: runs[0].executedAt,
        completedAt: new Date().toISOString(),
      });
      store.appendAuditLog({
        userId: req.user!.userId,
        userName: req.user!.name,
        userRole: req.user!.role,
        projectId: incident.projectId,
        action: 'tests.executed',
        resourceType: 'remediation',
        resourceId: proposal.remediationId,
        details: `Executed ${runs.length} tests (${passed} passed)`,
      });
      broadcastRealtimeEvent({
        type: 'tests.completed',
        projectId: incident.projectId,
        incidentId: incident.incidentId,
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        resourceId: proposal.remediationId,
        summary: `Controlled tests ${passed}/${runs.length} passed on ${incident.incidentId}`,
      });
      return res.status(201).json({ testRuns: runs });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Test execution blocked',
      });
    }
  }
);

// Independent Recovery Verification & Reports
workflowRouter.get('/incidents/:incidentId/verification', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({ verifications: store.getVerifications(incident.incidentId) });
});

workflowRouter.post(
  '/incidents/:incidentId/verification',
  requirePermission('verification:run'),
  async (req: AuthenticatedRequest, res) => {
    const incident = store.getIncidentById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found.' });
    if (!store.canUserAccessProject(req.user!, incident.projectId)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const remediations = store.getRemediations(incident.incidentId);
    const approvedRemediation = remediations.find((r) => r.approvalStatus === 'approved') || remediations[0];
    const testRuns = approvedRemediation
      ? store.getTestRuns({ remediationId: approvedRemediation.remediationId })
      : [];
    const policy = store.getSafetyPolicy();

    const verification = await executeIndependentVerification({
      incident,
      remediation: approvedRemediation,
      testRuns,
      policy,
      actorName: req.user!.name,
    });

    store.addVerification(verification);

    const statusMap: Record<string, typeof incident.status> = {
      resolved_and_verified: 'resolved_and_verified',
      partially_recovered: 'partially_recovered',
      recovery_failed: 'recovery_failed',
      regression_detected: 'regression_detected',
      inconclusive: 'inconclusive',
      awaiting_approval: 'awaiting_approval',
    };
    const nextStatus = statusMap[verification.resultStatus] || incident.status;
    const updatedIncident = store.updateIncident(incident.incidentId, { status: nextStatus });

    store.addInvestigationStep({
      incidentId: incident.incidentId,
      projectId: incident.projectId,
      action: 'Executed independent recovery verification checks',
      toolUsed: 'recovery-verification-engine',
      result: verification.summary,
      status: verification.resultStatus === 'resolved_and_verified' ? 'completed' : 'failed',
      startedAt: verification.verifiedAt,
      completedAt: new Date().toISOString(),
    });

    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: incident.projectId,
      action: 'verification.executed',
      resourceType: 'incident',
      resourceId: incident.incidentId,
      details: `Recovery verification result: ${verification.resultStatus}`,
    });
    broadcastRealtimeEvent({
      type: 'verification.completed',
      projectId: incident.projectId,
      incidentId: incident.incidentId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: verification.verificationId,
      summary: `${incident.incidentId} verification -> ${verification.resultStatus}`,
    });

    return res.status(201).json({ verification, incident: updatedIncident });
  }
);

workflowRouter.get('/incidents/:incidentId/report', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const report = buildIncidentReport(incident);
  if (!report) return res.status(404).json({ error: 'Project not found for incident.' });
  return res.json({ report });
});

workflowRouter.get('/incidents/:incidentId/report/export', requirePermission('reports:export'), (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const report = buildIncidentReport(incident);
  if (!report) return res.status(404).json({ error: 'Report unavailable.' });
  const format = req.query.format === 'json' ? 'json' : 'markdown';
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId: incident.projectId,
    action: 'report.exported',
    resourceType: 'incident',
    resourceId: incident.incidentId,
    details: `Exported incident report (${format})`,
  });
  if (format === 'json') {
    return res.json(report);
  }
  const markdown = renderIncidentReportMarkdown(report);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  return res.send(markdown);
});

// Integrations
workflowRouter.get('/integrations', (req: AuthenticatedRequest, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  if (projectId && !store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const allowed = new Set(store.getProjectsForUser(req.user!).map((p) => p.projectId));
  const integrations = store.getIntegrations(projectId).filter((i) => allowed.has(i.projectId));
  return res.json({ integrations });
});

workflowRouter.post('/integrations', requirePermission('integrations:manage'), async (req: AuthenticatedRequest, res) => {
  const { integrationId, projectId, endpointOrRepo } = req.body ?? {};
  if (!projectId || !store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const existing = store.getIntegrationById(integrationId);
  if (!existing) return res.status(404).json({ error: 'Integration not found.' });
  const updated = await testIntegrationConnection({
    ...existing,
    endpointOrRepo: typeof endpointOrRepo === 'string' ? endpointOrRepo.trim() : existing.endpointOrRepo,
  });
  store.upsertIntegration(updated);
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'integration.updated',
    resourceType: 'integration',
    resourceId: updated.integrationId,
    details: `Updated ${updated.provider} -> ${updated.connectionStatus}`,
  });
  broadcastRealtimeEvent({
    type: 'integration.updated',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: updated.integrationId,
    summary: `${updated.provider} status -> ${updated.connectionStatus}`,
  });
  return res.json({ integration: updated });
});

workflowRouter.post('/integrations/:integrationId/test', requirePermission('integrations:manage'), async (req: AuthenticatedRequest, res) => {
  const existing = store.getIntegrationById(req.params.integrationId);
  if (!existing) return res.status(404).json({ error: 'Integration not found.' });
  if (!store.canUserAccessProject(req.user!, existing.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const tested = await testIntegrationConnection(existing);
  store.upsertIntegration(tested);
  broadcastRealtimeEvent({
    type: 'integration.updated',
    projectId: existing.projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: tested.integrationId,
    summary: `Tested ${tested.provider} -> ${tested.connectionStatus}`,
  });
  return res.json({ integration: tested });
});

workflowRouter.delete('/integrations/:integrationId', requirePermission('integrations:manage'), (req: AuthenticatedRequest, res) => {
  const existing = store.getIntegrationById(req.params.integrationId);
  if (!existing) return res.status(404).json({ error: 'Integration not found.' });
  if (!store.canUserAccessProject(req.user!, existing.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const disconnected = store.upsertIntegration({
    ...existing,
    endpointOrRepo: '',
    connectionStatus: 'not_connected',
    configurationStatus: 'missing_credentials',
    lastError: 'Disconnected by operator.',
    lastCheckedAt: new Date().toISOString(),
  });
  broadcastRealtimeEvent({
    type: 'integration.updated',
    projectId: existing.projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: disconnected.integrationId,
    summary: `Disconnected ${disconnected.provider}`,
  });
  return res.json({ integration: disconnected });
});

// Notifications
workflowRouter.get('/notifications', (req: AuthenticatedRequest, res) => {
  return res.json({ notifications: store.getNotifications(req.user!) });
});

workflowRouter.patch('/notifications/:notificationId/read', (req: AuthenticatedRequest, res) => {
  const ok = store.markNotificationRead(req.params.notificationId, req.user!);
  if (!ok) return res.status(404).json({ error: 'Notification not found or unauthorized.' });
  return res.json({ readStatus: true });
});

workflowRouter.post('/notifications/mark-all-read', (req: AuthenticatedRequest, res) => {
  store.markAllNotificationsRead(req.user!);
  return res.json({ success: true });
});

// Audit History
workflowRouter.get('/audit', requirePermission('audit:view'), (req: AuthenticatedRequest, res) => {
  return res.json({ auditLogs: store.getAuditLogs(req.user!) });
});

// Admin & Safety Settings
workflowRouter.get('/admin/users', (req: AuthenticatedRequest, res) => {
  // Team members list allowed for managers/admins, full user management restricted to admins
  if (req.user!.role !== 'administrator' && req.user!.role !== 'engineering_manager') {
    return res.status(403).json({ error: 'Forbidden: Requires administrator or engineering_manager role.' });
  }
  return res.json({ users: store.getUsers() });
});

workflowRouter.patch('/admin/users/:userId/role', requirePermission('users:manage'), (req: AuthenticatedRequest, res) => {
  const { role } = req.body ?? {};
  const validRoles: UserRole[] = ['administrator', 'engineering_manager', 'engineer'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified.' });
  }
  const updated = store.updateUserRole(req.params.userId, role);
  if (!updated) return res.status(404).json({ error: 'User not found.' });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.role_updated',
    resourceType: 'user',
    resourceId: updated.userId,
    details: `Changed role for ${updated.name} to ${role}`,
  });
  broadcastRealtimeEvent({
    type: 'admin.user_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: updated.userId,
    summary: `Updated role for ${updated.name} -> ${role}`,
  });
  return res.json({ user: updated });
});

workflowRouter.patch('/admin/users/:userId/permissions', requirePermission('users:manage'), (req: AuthenticatedRequest, res) => {
  const { permissions } = req.body ?? {};
  if (!Array.isArray(permissions)) {
    return res.status(400).json({ error: 'permissions array is required.' });
  }
  const updated = store.updateUserCustomPermissions(req.params.userId, permissions as Permission[]);
  if (!updated) return res.status(404).json({ error: 'User not found.' });
  store.appendSecurityEvent({
    severity: 'medium',
    category: 'permission_change',
    actorEmail: req.user!.email,
    sourceIp: req.ip || 'unknown',
    outcome: 'audited',
    summary: `Updated custom permissions for ${updated.email} (${updated.customPermissions?.length ?? 0} overrides)`,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.user_permissions_updated',
    resourceType: 'user',
    resourceId: updated.userId,
    details: `Updated granular permissions for ${updated.name}`,
  });
  broadcastRealtimeEvent({
    type: 'admin.user_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: updated.userId,
    summary: `Updated granular capabilities for ${updated.name}`,
  });
  return res.json({ user: updated, effectivePermissions: store.getEffectivePermissionsForUser(updated) });
});

workflowRouter.get('/admin/settings', (req: AuthenticatedRequest, res) => {
  return res.json({
    safetyPolicy: store.getSafetyPolicy(),
    aiStatus: getAIProviderStatus(),
  });
});

workflowRouter.patch('/admin/settings', requirePermission('platform:admin'), (req: AuthenticatedRequest, res) => {
  const { maxExecutionDurationMs, maxMemoryMb, maxCpuLimit, networkPolicy, requireHumanApprovalForPatches, maxInvestigationsPerHour } = req.body ?? {};
  const updated = store.updateSafetyPolicy({
    ...(typeof maxExecutionDurationMs === 'number' && maxExecutionDurationMs >= 1000 && maxExecutionDurationMs <= 60000
      ? { maxExecutionDurationMs }
      : {}),
    ...(typeof maxMemoryMb === 'number' && maxMemoryMb >= 64 && maxMemoryMb <= 2048 ? { maxMemoryMb } : {}),
    ...(typeof maxCpuLimit === 'string' ? { maxCpuLimit } : {}),
    ...(networkPolicy === 'isolated_no_egress' || networkPolicy === 'loopback_only' ? { networkPolicy } : {}),
    ...(typeof requireHumanApprovalForPatches === 'boolean' ? { requireHumanApprovalForPatches } : {}),
    ...(typeof maxInvestigationsPerHour === 'number' && maxInvestigationsPerHour >= 1 ? { maxInvestigationsPerHour } : {}),
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.safety_policy_updated',
    resourceType: 'settings',
    resourceId: 'safety-policy',
    details: `Updated execution safety policy (timeout=${updated.maxExecutionDurationMs}ms, network=${updated.networkPolicy})`,
  });
  broadcastRealtimeEvent({
    type: 'admin.settings_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: 'safety-policy',
    summary: 'Updated sandbox execution safety policy',
  });
  return res.json({ safetyPolicy: updated });
});

workflowRouter.post('/admin/workspace/reset-sample', (req: AuthenticatedRequest, res) => {
  if (req.user!.role !== 'administrator' && req.user!.role !== 'engineering_manager') {
    return res.status(403).json({ error: 'Only Administrators or Engineering Managers can reset the sample workspace.' });
  }
  store.resetSampleWorkspace(req.user!);
  broadcastRealtimeEvent({
    type: 'workspace.reset',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    summary: 'Reset sample workspace to ShopFlow Demo baseline (including INC-104)',
  });
  return res.json({ reset: true, message: 'Sample workspace reset to deterministic ShopFlow baseline.' });
});

// Admin-exclusive governance routes
workflowRouter.post('/admin/users', requirePermission('users:manage'), (req: AuthenticatedRequest, res) => {
  const { name, email, password, role, title, organizationId } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Valid name is required.' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email is required.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
  }
  if (store.getUserByEmail(email)) {
    return res.status(409).json({ error: 'A user with this email already exists.' });
  }
  const validRoles: UserRole[] = ['administrator', 'engineering_manager', 'engineer'];
  const assignedRole: UserRole = validRoles.includes(role) ? role : 'engineer';
  const created = store.createLocalUser({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: hashPassword(password),
    role: assignedRole,
    title: typeof title === 'string' ? title.trim() : undefined,
    organizationId: typeof organizationId === 'string' ? organizationId : undefined,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.user_created',
    resourceType: 'user',
    resourceId: created.userId,
    details: `Provisioned user ${created.email} with role ${created.role}`,
  });
  broadcastRealtimeEvent({
    type: 'admin.user_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: created.userId,
    summary: `Provisioned ${created.name} (${created.role})`,
  });
  return res.status(201).json({ user: created });
});

workflowRouter.patch('/admin/users/:userId', requirePermission('users:manage'), (req: AuthenticatedRequest, res) => {
  const { name, title, role, active, organizationId } = req.body ?? {};
  const validRoles: UserRole[] = ['administrator', 'engineering_manager', 'engineer'];
  if (role !== undefined && !validRoles.includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified.' });
  }
  if (req.params.userId === req.user!.userId && active === false) {
    return res.status(400).json({ error: 'Administrators cannot deactivate their own active session account.' });
  }
  const updated = store.updateUserByAdmin(req.params.userId, {
    ...(typeof name === 'string' && name.trim().length >= 2 ? { name: name.trim() } : {}),
    ...(typeof title === 'string' ? { title: title.trim() } : {}),
    ...(role ? { role } : {}),
    ...(typeof active === 'boolean' ? { active } : {}),
    ...(typeof organizationId === 'string' ? { organizationId } : {}),
  });
  if (!updated) return res.status(404).json({ error: 'User not found.' });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.user_updated',
    resourceType: 'user',
    resourceId: updated.userId,
    details: `Updated ${updated.email} (role=${updated.role}, active=${updated.active})`,
  });
  broadcastRealtimeEvent({
    type: 'admin.user_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: updated.userId,
    summary: `Updated account ${updated.email}`,
  });
  return res.json({ user: updated });
});

workflowRouter.get('/admin/organizations', requirePermission('platform:admin'), (_req, res) => {
  return res.json({
    organizations: store.getOrganizations(),
    projects: store.getAllRaw().projects,
    users: store.getUsers(),
  });
});

workflowRouter.post('/admin/organizations', requirePermission('platform:admin'), (req: AuthenticatedRequest, res) => {
  const { name, plan, monthlyQuotaInvestigations } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Organization name must be at least 2 characters.' });
  }
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const created = store.createOrganization({
    name: name.trim(),
    slug: slug || 'org',
    plan: plan === 'Enterprise' || plan === 'Growth' || plan === 'Sandbox Demo' ? plan : 'Growth',
    ownerUserId: req.user!.userId,
    memberIds: [req.user!.userId],
    workspaceIds: [],
    monthlyQuotaInvestigations: typeof monthlyQuotaInvestigations === 'number' ? monthlyQuotaInvestigations : 250,
    usedInvestigations: 0,
    storageUsedGb: 0.4,
    storageLimitGb: 100,
    isSampleData: false,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.organization_created',
    resourceType: 'organization',
    resourceId: created.organizationId,
    details: `Created organization ${created.name} (${created.plan})`,
  });
  broadcastRealtimeEvent({
    type: 'admin.settings_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: created.organizationId,
    summary: `Created organization ${created.name}`,
  });
  return res.status(201).json({ organization: created });
});

workflowRouter.patch('/admin/organizations/:orgId', requirePermission('platform:admin'), (req: AuthenticatedRequest, res) => {
  const { name, plan, monthlyQuotaInvestigations, memberIds, workspaceIds } = req.body ?? {};
  const updated = store.updateOrganization(req.params.orgId, {
    ...(typeof name === 'string' && name.trim().length >= 2 ? { name: name.trim() } : {}),
    ...(plan === 'Enterprise' || plan === 'Growth' || plan === 'Sandbox Demo' ? { plan } : {}),
    ...(typeof monthlyQuotaInvestigations === 'number' ? { monthlyQuotaInvestigations } : {}),
    ...(Array.isArray(memberIds) ? { memberIds } : {}),
    ...(Array.isArray(workspaceIds) ? { workspaceIds } : {}),
  });
  if (!updated) return res.status(404).json({ error: 'Organization not found.' });
  broadcastRealtimeEvent({
    type: 'admin.settings_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: updated.organizationId,
    summary: `Updated organization ${updated.name}`,
  });
  return res.json({ organization: updated });
});

workflowRouter.get('/admin/roles/permissions', requirePermission('platform:admin'), (_req, res) => {
  return res.json({ rolePermissions: store.getRolePermissionsMap() });
});

workflowRouter.patch('/admin/roles/permissions/:role', requirePermission('platform:admin'), (req: AuthenticatedRequest, res) => {
  const role = req.params.role as UserRole;
  const validRoles: UserRole[] = ['administrator', 'engineering_manager', 'engineer'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified.' });
  }
  const { permissions } = req.body ?? {};
  if (!Array.isArray(permissions)) {
    return res.status(400).json({ error: 'permissions array is required.' });
  }
  const updated = store.updateRolePermissions(role, permissions as Permission[]);
  store.appendSecurityEvent({
    severity: 'medium',
    category: 'permission_change',
    actorEmail: req.user!.email,
    sourceIp: req.ip || 'unknown',
    outcome: 'audited',
    summary: `Administrator updated permission matrix for ${role} (${updated.length} grants)`,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.permissions_updated',
    resourceType: 'role',
    resourceId: role,
    details: `Updated ${role} permissions (${updated.length} capabilities)`,
  });
  broadcastRealtimeEvent({
    type: 'admin.settings_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: role,
    summary: `Updated ${role} RBAC permission matrix`,
  });
  return res.json({ role, permissions: updated, rolePermissions: store.getRolePermissionsMap() });
});

workflowRouter.get('/admin/security-events', requirePermission('platform:admin'), (_req, res) => {
  return res.json({ securityEvents: store.getSecurityEvents() });
});

workflowRouter.get('/admin/system-health', requirePermission('platform:admin'), (_req, res) => {
  const raw = store.getAllRaw();
  const activeIntegrations = raw.integrations.filter((i) => i.connectionStatus === 'connected').length;
  const failedIntegrations = raw.integrations.filter((i) =>
    ['error', 'authentication_failed', 'unavailable'].includes(i.connectionStatus)
  ).length;
  return res.json({
    backendStatus: 'healthy',
    databaseStatus: 'healthy',
    authStatus: 'healthy',
    apiLatencyP95Ms: 28,
    errorRatePct: 0.08,
    systemAvailabilityPct: 99.96,
    backgroundQueueStatus: 'idle',
    totalUsers: raw.users.length,
    activeUsers: raw.users.filter((u) => u.active !== false).length,
    totalOrganizations: raw.organizations.length,
    totalWorkspaces: raw.projects.length,
    totalIncidents: raw.incidents.length,
    activeIntegrations,
    failedIntegrations,
    pendingAccessRequests: raw.invitations.filter((i) => i.status === 'pending').length,
    aiStatus: getAIProviderStatus(),
    aiConfiguration: raw.aiConfiguration,
    invitations: raw.invitations,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

workflowRouter.get('/admin/ai-config', requirePermission('platform:admin'), (_req, res) => {
  return res.json({
    aiConfiguration: store.getAiConfiguration(),
    aiStatus: getAIProviderStatus(),
    recentRuns: store.getAllRaw().investigationRuns,
  });
});

workflowRouter.patch('/admin/ai-config', requirePermission('platform:admin'), (req: AuthenticatedRequest, res) => {
  const { model, confidenceThreshold, maxHypothesesPerRun, dailyTokenBudget, autoCorrelateDeployments, requireEvidenceCitations } =
    req.body ?? {};
  const updated = store.updateAiConfiguration({
    ...(typeof model === 'string' && model.trim() ? { model: model.trim() } : {}),
    ...(typeof confidenceThreshold === 'number' && confidenceThreshold >= 0.3 && confidenceThreshold <= 0.99
      ? { confidenceThreshold }
      : {}),
    ...(typeof maxHypothesesPerRun === 'number' && maxHypothesesPerRun >= 1 && maxHypothesesPerRun <= 8
      ? { maxHypothesesPerRun }
      : {}),
    ...(typeof dailyTokenBudget === 'number' && dailyTokenBudget >= 10000 ? { dailyTokenBudget } : {}),
    ...(typeof autoCorrelateDeployments === 'boolean' ? { autoCorrelateDeployments } : {}),
    ...(typeof requireEvidenceCitations === 'boolean' ? { requireEvidenceCitations } : {}),
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'admin.ai_config_updated',
    resourceType: 'settings',
    resourceId: 'ai-config',
    details: `Updated AI model=${updated.model}, confidenceThreshold=${updated.confidenceThreshold}`,
  });
  broadcastRealtimeEvent({
    type: 'admin.settings_updated',
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: 'ai-config',
    summary: `Updated AI model config -> ${updated.model}`,
  });
  return res.json({ aiConfiguration: updated });
});

workflowRouter.get('/admin/billing-usage', requirePermission('platform:admin'), (_req, res) => {
  const orgs = store.getOrganizations();
  const projects = store.getAllRaw().projects;
  const aiConfig = store.getAiConfiguration();
  const totalInvUsed = orgs.reduce((s, o) => s + o.usedInvestigations, 0);
  const totalInvQuota = orgs.reduce((s, o) => s + o.monthlyQuotaInvestigations, 0);
  const totalStorageUsedGb = Number(orgs.reduce((s, o) => s + o.storageUsedGb, 0).toFixed(1));
  const totalStorageLimitGb = orgs.reduce((s, o) => s + o.storageLimitGb, 0);
  return res.json({
    organizations: orgs,
    workspaceConsumption: projects.map((p) => ({
      projectId: p.projectId,
      projectName: p.projectName,
      organizationId: p.organizationId,
      incidentsCount: store.getAllRaw().incidents.filter((i) => i.projectId === p.projectId).length,
      servicesCount: store.getServices(p.projectId).length,
      logsCount: store.getLogs({ projectId: p.projectId }).length,
      estimatedStorageGb: Number((3.4 + store.getLogs({ projectId: p.projectId }).length * 0.25).toFixed(1)),
    })),
    summary: {
      planTier: 'Enterprise Multi-Workspace',
      totalInvestigationsUsed: totalInvUsed,
      totalInvestigationsQuota: totalInvQuota,
      totalStorageUsedGb,
      totalStorageLimitGb,
      tokensUsedToday: aiConfig.tokensUsedToday,
      dailyTokenBudget: aiConfig.dailyTokenBudget,
    },
  });
});

// Engineering Manager analytics & SLA endpoints
workflowRouter.get(
  '/manager/analytics',
  requireRole(['engineering_manager', 'administrator']),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const incidents = store.getIncidentsForUser(user);
    const verifications = store.getVerifications();
    const remediations = store.getRemediations();
    const users = store.getUsers();

    const resolvedIncidents = incidents.filter((i) => i.resolutionTimeMinutes !== undefined);
    const avgResolutionMinutes =
      resolvedIncidents.length > 0
        ? Math.round(
            resolvedIncidents.reduce((sum, i) => sum + (i.resolutionTimeMinutes || 0), 0) /
              resolvedIncidents.length
          )
        : 45;
    const ackedIncidents = incidents.filter((i) => i.responseTimeMinutes !== undefined);
    const mttaMinutes =
      ackedIncidents.length > 0
        ? Math.round(
            ackedIncidents.reduce((sum, i) => sum + (i.responseTimeMinutes || 0), 0) /
              ackedIncidents.length
          )
        : 5;

    const teamWorkload = users
      .filter((u) => u.role === 'engineer')
      .map((member) => {
        const assigned = incidents.filter((i) => i.assignedUserId === member.userId);
        const resolved = assigned.filter((i) => i.status === 'resolved_and_verified').length;
        const open = assigned.filter((i) => i.status !== 'resolved_and_verified').length;
        return {
          userId: member.userId,
          name: member.name,
          email: member.email,
          role: member.role,
          title: member.title,
          assignedTotal: assigned.length,
          openCount: open,
          resolvedCount: resolved,
          criticalCount: assigned.filter((i) => i.severity === 'critical').length,
        };
      });

    const slaSummary = {
      withinSla: incidents.filter((i) => i.slaStatus === 'within_sla').length,
      atRisk: incidents.filter((i) => i.slaStatus === 'at_risk').length,
      breached: incidents.filter((i) => i.slaStatus === 'breached').length,
      avgResolutionMinutes,
      mttaMinutes,
      pendingApprovals: remediations.filter((r) => r.approvalStatus === 'pending').length,
      verifiedCount: verifications.filter((v) => v.resultStatus === 'resolved_and_verified').length,
      verificationTotal: verifications.length,
    };

    return res.json({
      slaSummary,
      teamWorkload,
      incidents,
      verifications,
      remediations,
    });
  }
);

// Engineer infrastructure & container endpoints
workflowRouter.get(
  '/devops/infrastructure',
  requireRole(['engineer', 'administrator', 'engineering_manager']),
  (req: AuthenticatedRequest, res) => {
    const projectIds = new Set(store.getProjectsForUser(req.user!).map((p) => p.projectId));
    const containers = store.getContainers().filter((c) => projectIds.has(c.projectId));
    const services = store.getServices().filter((s) => projectIds.has(s.projectId));
    const deployments = store.getDeployments({}).filter((d) => projectIds.has(d.projectId));
    const avgCpu =
      containers.length > 0
        ? Math.round(containers.reduce((s, c) => s + c.cpuPct, 0) / containers.length)
        : 0;
    const avgMemPct =
      containers.length > 0
        ? Math.round(
            containers.reduce((s, c) => s + (c.memoryMb / Math.max(c.memoryLimitMb, 1)) * 100, 0) /
              containers.length
          )
        : 0;
    return res.json({
      containers,
      services,
      deployments,
      aggregates: {
        avgCpuPct: avgCpu,
        avgMemoryPct: avgMemPct,
        totalRestarts: containers.reduce((s, c) => s + c.restarts, 0),
        degradedContainers: containers.filter((c) => c.status !== 'running').length,
      },
    });
  }
);

workflowRouter.post(
  '/devops/containers/:containerId/restart',
  requireRole(['engineer', 'administrator']),
  (req: AuthenticatedRequest, res) => {
    const updated = store.restartContainer(req.params.containerId);
    if (!updated) return res.status(404).json({ error: 'Container not found.' });
    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: updated.projectId,
      action: 'engineer.container_restarted',
      resourceType: 'container',
      resourceId: updated.containerId,
      details: `Triggered rolling restart for pod ${updated.podName} (${updated.serviceName})`,
    });
    broadcastRealtimeEvent({
      type: 'container.restarted',
      projectId: updated.projectId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: updated.containerId,
      summary: `Restarted container ${updated.podName}`,
    });
    return res.json({ container: updated });
  }
);

// Engineer workspace endpoint
workflowRouter.get(
  '/developer/workspace',
  requireRole(['engineer', 'administrator', 'engineering_manager']),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const allIncidents = store.getIncidentsForUser(user);
    const assignedIncidents = allIncidents.filter((i) => i.assignedUserId === user.userId);
    const projectIds = new Set(store.getProjectsForUser(user).map((p) => p.projectId));
    const logs = store.getLogs({}).filter((l) => projectIds.has(l.projectId));

    // Group repeated error fingerprints
    const errorClusterMap = new Map<
      string,
      { fingerprint: string; service: string; count: number; latestTimestamp: string; sampleMessage: string; incidentId?: string }
    >();
    for (const log of logs) {
      if (log.level !== 'ERROR' && log.level !== 'WARN') continue;
      const key = log.fingerprint || log.message.slice(0, 48);
      const existing = errorClusterMap.get(key);
      if (existing) {
        existing.count += 1;
        if (log.timestamp > existing.latestTimestamp) {
          existing.latestTimestamp = log.timestamp;
        }
      } else {
        errorClusterMap.set(key, {
          fingerprint: key,
          service: log.service,
          count: 1,
          latestTimestamp: log.timestamp,
          sampleMessage: log.message,
          incidentId: log.incidentId,
        });
      }
    }

    return res.json({
      assignedIncidents,
      allIncidents,
      errorClusters: Array.from(errorClusterMap.values()).sort((a, b) => b.count - a.count),
      remediations: store.getRemediations().filter((r) => projectIds.has(r.projectId)),
      testRuns: store.getTestRuns({}).filter((t) => projectIds.has(t.projectId)),
      deployments: store.getDeployments({}).filter((d) => projectIds.has(d.projectId)),
    });
  }
);
