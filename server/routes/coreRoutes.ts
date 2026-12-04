import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requirePermission } from '../security/auth.ts';
import { isValidStatusTransition } from '../security/permissions.ts';
import { broadcastRealtimeEvent, sseStreamHandler } from '../services/realtimeBus.ts';
import { findSimilarIncidents } from '../services/reportService.ts';
import { store } from '../store/persistence.ts';
import type { IncidentSeverity, IncidentStatus, UserRole } from '../../src/types/incidentpilot.ts';

export const coreRouter = Router();

coreRouter.use(requireAuth);

// Real-time Server-Sent Events stream for cross-portal synchronization
coreRouter.get('/events/stream', sseStreamHandler);

// Dashboard overview computed from persisted application state
coreRouter.get('/dashboard/summary', (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const projects = store.getProjectsForUser(user);
  const projectIds = new Set(projects.map((p) => p.projectId));
  const incidents = store.getIncidentsForUser(user);
  const services = store.getServices().filter((s) => projectIds.has(s.projectId));
  const reproductions = store.getReproductionRuns().filter((r) => projectIds.has(r.projectId));
  const hypotheses = incidents.flatMap((i) => store.getHypotheses(i.incidentId));
  const tests = incidents.flatMap((i) => store.getTestRuns({ incidentId: i.incidentId }));
  const verifications = incidents.flatMap((i) => store.getVerifications(i.incidentId));
  const auditLogs = store.getAuditLogs(user).slice(0, 15);
  const invRuns = incidents.flatMap((i) => store.getInvestigationRuns(i.incidentId));

  const openStatuses = new Set<IncidentStatus>([
    'new',
    'investigating',
    'evidence_collection',
    'root_cause_identified',
    'reproduction_in_progress',
    'remediation_proposed',
    'awaiting_approval',
    'testing',
    'recovery_verification',
  ]);

  const totalIncidents = incidents.length;
  const openIncidents = incidents.filter((i) => openStatuses.has(i.status)).length;
  const investigationsRunning = incidents.filter((i) =>
    ['investigating', 'evidence_collection'].includes(i.status)
  ).length;
  const resolvedVerified = incidents.filter((i) => i.status === 'resolved_and_verified').length;
  const partiallyRecovered = incidents.filter((i) => i.status === 'partially_recovered').length;
  const failedOrInconclusive = incidents.filter((i) =>
    ['recovery_failed', 'regression_detected', 'inconclusive'].includes(i.status)
  ).length;
  const criticalIncidents = incidents.filter((i) => i.severity === 'critical').length;

  const avgDurationMs =
    invRuns.length > 0
      ? Math.round(invRuns.reduce((sum, r) => sum + r.durationMs, 0) / invRuns.length)
      : 0;

  const identifiedCount = new Set(
    hypotheses.filter((h) => h.confidenceLevel !== 'insufficient_evidence').map((h) => h.incidentId)
  ).size;
  const rootCauseRate = totalIncidents > 0 ? Math.round((identifiedCount / totalIncidents) * 100) : 0;

  const reproducedCount = reproductions.filter((r) => r.resultStatus === 'failure_reproduced').length;
  const reproductionSuccessRate =
    reproductions.length > 0 ? Math.round((reproducedCount / reproductions.length) * 100) : 0;

  const passedTests = tests.filter((t) => t.status === 'passed').length;
  const testPassRate = tests.length > 0 ? Math.round((passedTests / tests.length) * 100) : 0;

  const verifiedRecoveries = verifications.filter((v) => v.resultStatus === 'resolved_and_verified').length;
  const verificationRate =
    verifications.length > 0 ? Math.round((verifiedRecoveries / verifications.length) * 100) : 0;

  const healthyServices = services.filter((s) => s.healthStatus === 'healthy').length;
  const availabilityRate =
    services.length > 0 ? Math.round((healthyServices / services.length) * 100) : 0;

  return res.json({
    incidentOverview: {
      totalIncidents,
      openIncidents,
      investigationsRunning,
      resolvedVerified,
      partiallyRecovered,
      failedOrInconclusive,
      criticalIncidents,
    },
    operationalMetrics: {
      avgInvestigationDurationMs: avgDurationMs,
      rootCauseIdentificationRatePct: rootCauseRate,
      reproductionSuccessRatePct: reproductionSuccessRate,
      patchTestPassRatePct: testPassRate,
      recoveryVerificationRatePct: verificationRate,
      currentServiceAvailabilityPct: availabilityRate,
    },
    serviceHealth: {
      healthy: healthyServices,
      degraded: services.filter((s) => s.healthStatus === 'degraded').length,
      unavailable: services.filter((s) => s.healthStatus === 'unavailable').length,
      insufficientTelemetry: services.filter((s) => s.healthStatus === 'insufficient_telemetry').length,
      withActiveIncidents: new Set(
        incidents.filter((i) => openStatuses.has(i.status)).map((i) => i.serviceId)
      ).size,
    },
    recentActivity: auditLogs,
    hasSampleData: projects.some((p) => p.isSampleData),
  });
});

// Projects
coreRouter.get('/projects', (req: AuthenticatedRequest, res) => {
  const projects = store.getProjectsForUser(req.user!);
  return res.json({ projects });
});

coreRouter.post('/projects', requirePermission('projects:create'), (req: AuthenticatedRequest, res) => {
  const { projectName, description, environments } = req.body ?? {};
  if (typeof projectName !== 'string' || projectName.trim().length < 2 || projectName.trim().length > 120) {
    return res.status(400).json({ error: 'Project name must be between 2 and 120 characters.' });
  }
  const project = store.createProject(
    {
      projectName: projectName.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      ownerId: req.user!.userId,
      status: 'active',
      environments: Array.isArray(environments) && environments.length > 0 ? environments : ['production', 'staging'],
      isSampleData: false,
    },
    req.user!
  );
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId: project.projectId,
    action: 'project.created',
    resourceType: 'project',
    resourceId: project.projectId,
    details: `Created project ${project.projectName}`,
  });
  broadcastRealtimeEvent({
    type: 'project.updated',
    projectId: project.projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: project.projectId,
    summary: `Created workspace ${project.projectName}`,
  });
  return res.status(201).json({ project });
});

coreRouter.get('/projects/:projectId', (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied for this project.' });
  }
  const project = store.getProjectById(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found.' });
  return res.json({
    project,
    members: store.getProjectMembers(projectId),
    invitations: store.getProjectInvitations(projectId),
    services: store.getServices(projectId),
    dependencies: store.getDependencies(projectId),
    incidents: store.getIncidentsForUser(req.user!).filter((i) => i.projectId === projectId),
  });
});

coreRouter.patch('/projects/:projectId', requirePermission('projects:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied for this project.' });
  }
  const { projectName, description, status, environments } = req.body ?? {};
  const updated = store.updateProject(projectId, {
    ...(typeof projectName === 'string' ? { projectName: projectName.trim() } : {}),
    ...(typeof description === 'string' ? { description: description.trim() } : {}),
    ...(status === 'active' || status === 'archived' ? { status } : {}),
    ...(Array.isArray(environments) ? { environments } : {}),
  });
  if (!updated) return res.status(404).json({ error: 'Project not found.' });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'project.updated',
    resourceType: 'project',
    resourceId: projectId,
    details: `Updated project (${updated.status})`,
  });
  broadcastRealtimeEvent({
    type: 'project.updated',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: projectId,
    summary: `Updated workspace ${updated.projectName}`,
  });
  return res.json({ project: updated });
});

coreRouter.delete('/projects/:projectId', requirePermission('projects:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const deleted = store.deleteProject(projectId);
  if (!deleted) return res.status(404).json({ error: 'Project not found.' });
  return res.json({ deleted: true });
});

coreRouter.post('/projects/:projectId/members', requirePermission('projects:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { userId, role } = req.body ?? {};
  const targetUser = store.getUserById(userId);
  if (!targetUser) return res.status(404).json({ error: 'User not found.' });
  const validRole: UserRole = ['administrator', 'engineering_manager', 'engineer'].includes(role)
    ? role
    : targetUser.role;
  const member = store.addProjectMember({
    userId: targetUser.userId,
    projectId,
    name: targetUser.name,
    email: targetUser.email,
    role: validRole,
    addedAt: new Date().toISOString(),
  });
  broadcastRealtimeEvent({
    type: 'project.updated',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: member.userId,
    summary: `Added ${member.name} to workspace`,
  });
  return res.status(201).json({ member });
});

coreRouter.post('/projects/:projectId/invitations', requirePermission('projects:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { email, role } = req.body ?? {};
  if (typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email is required.' });
  }
  const invitation = store.createInvitation({
    projectId,
    email: email.trim().toLowerCase(),
    role: ['administrator', 'engineering_manager', 'engineer'].includes(role) ? role : 'engineer',
    invitedBy: req.user!.userId,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'project.member_invited',
    resourceType: 'invitation',
    resourceId: invitation.invitationId,
    details: `Invited ${invitation.email} as ${invitation.role}`,
  });
  return res.status(201).json({ invitation });
});

// Services & Dependencies
coreRouter.get('/projects/:projectId/services', (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({
    services: store.getServices(projectId),
    dependencies: store.getDependencies(projectId),
  });
});

coreRouter.post('/projects/:projectId/services', requirePermission('services:register'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { serviceName, description, serviceType, environment, repositoryRef } = req.body ?? {};
  if (typeof serviceName !== 'string' || serviceName.trim().length < 2) {
    return res.status(400).json({ error: 'Service name is required.' });
  }
  const proj = store.getProjectById(projectId);
  const service = store.createService({
    projectId,
    serviceName: serviceName.trim(),
    description: typeof description === 'string' ? description.trim() : '',
    serviceType: serviceType || 'backend_api',
    environment: environment || 'staging',
    healthStatus: 'insufficient_telemetry',
    repositoryRef: typeof repositoryRef === 'string' ? repositoryRef.trim() : undefined,
    monitoringEnabled: true,
    isSampleData: proj?.isSampleData ?? false,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'service.registered',
    resourceType: 'service',
    resourceId: service.serviceId,
    details: `Registered service ${service.serviceName} (${service.serviceType})`,
  });
  broadcastRealtimeEvent({
    type: 'service.updated',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: service.serviceId,
    summary: `Registered service ${service.serviceName}`,
  });
  return res.status(201).json({ service });
});

coreRouter.get('/services/:serviceId', (req: AuthenticatedRequest, res) => {
  const service = store.getServiceById(req.params.serviceId);
  if (!service) return res.status(404).json({ error: 'Service not found.' });
  if (!store.canUserAccessProject(req.user!, service.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const incidents = store
    .getIncidentsForUser(req.user!)
    .filter((i) => i.serviceId === service.serviceId);
  const dependencies = store
    .getDependencies(service.projectId)
    .filter((d) => d.sourceServiceId === service.serviceId || d.targetServiceId === service.serviceId);
  return res.json({ service, incidents, dependencies });
});

coreRouter.patch('/services/:serviceId', requirePermission('services:manage'), (req: AuthenticatedRequest, res) => {
  const existing = store.getServiceById(req.params.serviceId);
  if (!existing) return res.status(404).json({ error: 'Service not found.' });
  if (!store.canUserAccessProject(req.user!, existing.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const updated = store.updateService(existing.serviceId, req.body ?? {});
  if (updated) {
    store.appendAuditLog({
      userId: req.user!.userId,
      userName: req.user!.name,
      userRole: req.user!.role,
      projectId: existing.projectId,
      action: 'service.updated',
      resourceType: 'service',
      resourceId: existing.serviceId,
      details: `Updated ${updated.serviceName} health=${updated.healthStatus}`,
    });
    broadcastRealtimeEvent({
      type: 'service.updated',
      projectId: existing.projectId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      resourceId: existing.serviceId,
      summary: `${updated.serviceName} marked ${updated.healthStatus}`,
    });
  }
  return res.json({ service: updated });
});

coreRouter.delete('/services/:serviceId', requirePermission('services:manage'), (req: AuthenticatedRequest, res) => {
  const existing = store.getServiceById(req.params.serviceId);
  if (!existing) return res.status(404).json({ error: 'Service not found.' });
  if (!store.canUserAccessProject(req.user!, existing.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  store.deleteService(existing.serviceId);
  broadcastRealtimeEvent({
    type: 'service.updated',
    projectId: existing.projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: existing.serviceId,
    summary: `Removed service ${existing.serviceName}`,
  });
  return res.json({ deleted: true });
});

coreRouter.post('/projects/:projectId/dependencies', requirePermission('services:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { sourceServiceId, targetServiceId, relationshipType } = req.body ?? {};
  if (!sourceServiceId || !targetServiceId || sourceServiceId === targetServiceId) {
    return res.status(400).json({ error: 'Distinct source and target services are required.' });
  }
  const dep = store.addDependency({
    projectId,
    sourceServiceId,
    targetServiceId,
    relationshipType: relationshipType || 'http_sync',
  });
  broadcastRealtimeEvent({
    type: 'service.updated',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: dep.dependencyId,
    summary: `Added dependency edge (${dep.relationshipType})`,
  });
  return res.status(201).json({ dependency: dep });
});

coreRouter.post('/projects/:projectId/deployments', requirePermission('services:manage'), (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { serviceId, version, commitId, commitMessage, changedFiles, environment, status, summary } = req.body ?? {};
  if (typeof serviceId !== 'string' || typeof version !== 'string' || version.trim().length < 1) {
    return res.status(400).json({ error: 'Service and deployment version are required.' });
  }
  const svc = store.getServiceById(serviceId);
  if (!svc || (svc.projectId !== projectId && svc.projectId.toLowerCase() !== projectId.toLowerCase())) {
    return res.status(400).json({ error: 'Selected service does not belong to this project.' });
  }
  const normalizedStatus: 'succeeded' | 'rolled_back' | 'failed' =
    status === 'rolled_back' || status === 'failed' ? status : 'succeeded';
  const parsedChangedFiles = Array.isArray(changedFiles)
    ? changedFiles.map(String).filter(Boolean)
    : typeof changedFiles === 'string' && changedFiles.trim()
    ? changedFiles.split(',').map((s) => s.trim()).filter(Boolean)
    : [`services/${svc.serviceName.toLowerCase().replace(/\s+/g, '-')}/config.ts`];
  const resolvedMessage =
    typeof commitMessage === 'string' && commitMessage.trim()
      ? commitMessage.trim()
      : typeof summary === 'string' && summary.trim()
      ? summary.trim()
      : `Deployed ${version.trim()} to ${svc.serviceName}`;

  const deployment = store.addDeployment({
    projectId,
    serviceId,
    serviceName: svc.serviceName,
    version: version.trim(),
    commitId: typeof commitId === 'string' && commitId.trim() ? commitId.trim() : 'manual-sha',
    commitMessage: resolvedMessage,
    author: req.user!.name,
    changedFiles: parsedChangedFiles,
    deployedAt: new Date().toISOString(),
    environment: environment || svc.environment,
    status: normalizedStatus,
    correlationNote: typeof summary === 'string' && summary.trim() ? summary.trim() : undefined,
    isSampleData: false,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'deployment.recorded',
    resourceType: 'deployment',
    resourceId: deployment.deploymentId,
    details: `Recorded deployment ${deployment.version} for ${svc.serviceName}`,
  });
  broadcastRealtimeEvent({
    type: 'deployment.created',
    projectId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: deployment.deploymentId,
    summary: `Recorded deployment ${deployment.version} on ${svc.serviceName}`,
  });
  return res.status(201).json({ deployment });
});

// Incidents
coreRouter.get('/incidents', (req: AuthenticatedRequest, res) => {
  const incidents = store.getIncidentsForUser(req.user!);
  return res.json({ incidents });
});

coreRouter.post('/incidents', requirePermission('incidents:create'), (req: AuthenticatedRequest, res) => {
  const { projectId, serviceId, title, description, severity, environment, source, scenarioId } = req.body ?? {};
  if (!projectId || !store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied or invalid project.' });
  }
  if (typeof title !== 'string' || title.trim().length < 3) {
    return res.status(400).json({ error: 'Incident title must be at least 3 characters.' });
  }
  const svc = store.getServiceById(serviceId);
  if (!svc || svc.projectId !== projectId) {
    return res.status(400).json({ error: 'Affected service must belong to the selected project.' });
  }
  const proj = store.getProjectById(projectId);
  const now = new Date();
  const windowStart = new Date(now.getTime() - 15 * 60_000).toISOString();
  const incident = store.createIncident({
    projectId,
    serviceId,
    scenarioId: typeof scenarioId === 'string' ? scenarioId : undefined,
    title: title.trim(),
    description: typeof description === 'string' ? description.trim() : '',
    severity: (['critical', 'high', 'medium', 'low', 'informational'].includes(severity)
      ? severity
      : 'medium') as IncidentSeverity,
    status: 'new',
    source: typeof source === 'string' ? source : 'Manual UI Report',
    assignedUserId: req.user!.userId,
    environment: environment || svc.environment,
    detectedAt: now.toISOString(),
    timeWindowStart: windowStart,
    timeWindowEnd: now.toISOString(),
    isSampleData: Boolean(proj?.isSampleData && scenarioId),
    createdBy: req.user!.userId,
  });

  store.addInvestigationStep({
    incidentId: incident.incidentId,
    projectId,
    action: `Incident ${incident.incidentId} created (${incident.severity})`,
    toolUsed: 'incident-intake',
    result: `Assigned to ${req.user!.name} for ${svc.serviceName}`,
    status: 'completed',
    startedAt: now.toISOString(),
    completedAt: now.toISOString(),
  });

  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId,
    action: 'incident.created',
    resourceType: 'incident',
    resourceId: incident.incidentId,
    details: `Created incident "${incident.title}" (${incident.severity})`,
  });
  broadcastRealtimeEvent({
    type: 'incident.created',
    projectId,
    incidentId: incident.incidentId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: incident.incidentId,
    summary: `Created ${incident.incidentId}: ${incident.title}`,
  });

  return res.status(201).json({ incident });
});

coreRouter.get('/incidents/:incidentId', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied for this incident.' });
  }
  return res.json({
    incident,
    service: store.getServiceById(incident.serviceId),
    project: store.getProjectById(incident.projectId),
    comments: store.getComments(incident.incidentId),
  });
});

coreRouter.patch('/incidents/:incidentId', requirePermission('incidents:edit'), (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { title, description, severity, status, assignedUserId, environment } = req.body ?? {};
  if (status && status !== incident.status) {
    if (!isValidStatusTransition(incident.status, status, false)) {
      return res.status(400).json({
        error: `Invalid status transition from "${incident.status}" to "${status}". Recovery verification must pass before marking resolved_and_verified.`,
      });
    }
  }
  const updated = store.updateIncident(incident.incidentId, {
    ...(typeof title === 'string' ? { title: title.trim() } : {}),
    ...(typeof description === 'string' ? { description: description.trim() } : {}),
    ...(severity ? { severity } : {}),
    ...(status ? { status } : {}),
    ...(assignedUserId !== undefined ? { assignedUserId } : {}),
    ...(environment ? { environment } : {}),
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId: incident.projectId,
    action: 'incident.updated',
    resourceType: 'incident',
    resourceId: incident.incidentId,
    details: `Updated incident (status=${updated?.status}, severity=${updated?.severity})`,
  });
  broadcastRealtimeEvent({
    type: 'incident.updated',
    projectId: incident.projectId,
    incidentId: incident.incidentId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: incident.incidentId,
    summary: `${incident.incidentId} updated -> ${updated?.status}`,
  });
  return res.json({ incident: updated });
});

coreRouter.post('/incidents/:incidentId/assign', requirePermission('incidents:assign'), (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { assignedUserId, priority, deadlineAt, slaTargetMinutes } = req.body ?? {};
  const assignee = store.getUserById(assignedUserId);
  if (!assignee) return res.status(404).json({ error: 'Assignee user not found.' });
  const updated = store.updateIncident(incident.incidentId, {
    assignedUserId: assignee.userId,
    ...(priority && ['P1', 'P2', 'P3', 'P4'].includes(priority) ? { priority } : {}),
    ...(typeof deadlineAt === 'string' && deadlineAt ? { deadlineAt } : {}),
    ...(typeof slaTargetMinutes === 'number' && slaTargetMinutes > 0 ? { slaTargetMinutes } : {}),
  });
  store.addNotification({
    userId: assignee.userId,
    projectId: incident.projectId,
    incidentId: incident.incidentId,
    type: 'incident_assigned',
    message: `Assigned ${incident.incidentId} (${updated?.priority || 'P2'}): ${incident.title}`,
    readStatus: false,
  });
  store.appendAuditLog({
    userId: req.user!.userId,
    userName: req.user!.name,
    userRole: req.user!.role,
    projectId: incident.projectId,
    action: 'incident.assigned',
    resourceType: 'incident',
    resourceId: incident.incidentId,
    details: `Assigned ${incident.incidentId} to ${assignee.name} (${updated?.priority || 'P2'})`,
  });
  broadcastRealtimeEvent({
    type: 'incident.assigned',
    projectId: incident.projectId,
    incidentId: incident.incidentId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: incident.incidentId,
    summary: `Assigned ${incident.incidentId} to ${assignee.name} (${updated?.priority || 'P2'})`,
  });
  return res.json({ incident: updated });
});

coreRouter.post('/incidents/:incidentId/comments', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { body } = req.body ?? {};
  if (typeof body !== 'string' || body.trim().length < 1) {
    return res.status(400).json({ error: 'Comment body is required.' });
  }
  const comment = store.addComment({
    incidentId: incident.incidentId,
    projectId: incident.projectId,
    authorId: req.user!.userId,
    authorName: req.user!.name,
    authorRole: req.user!.role,
    body: body.trim(),
  });
  broadcastRealtimeEvent({
    type: 'comment.added',
    projectId: incident.projectId,
    incidentId: incident.incidentId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: comment.commentId,
    summary: `Comment added on ${incident.incidentId}`,
  });
  return res.status(201).json({ comment });
});

coreRouter.get('/incidents/:incidentId/similar', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const pool = store.getIncidentsForUser(req.user!);
  return res.json({ similar: findSimilarIncidents(incident, pool) });
});

// Evidence & Telemetry
coreRouter.get('/incidents/:incidentId/evidence', (req: AuthenticatedRequest, res) => {
  const incident = store.getIncidentById(req.params.incidentId);
  if (!incident) return res.status(404).json({ error: 'Incident not found.' });
  if (!store.canUserAccessProject(req.user!, incident.projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({
    logs: store.getLogs({ incidentId: incident.incidentId }),
    metrics: store.getMetrics({ incidentId: incident.incidentId }),
    traces: store.getTraces({ incidentId: incident.incidentId }),
    deployments: store.getDeployments({ projectId: incident.projectId }),
  });
});

coreRouter.get('/projects/:projectId/telemetry', (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  return res.json({
    logs: store.getLogs({ projectId }),
    metrics: store.getMetrics({ projectId }),
    traces: store.getTraces({ projectId }),
    deployments: store.getDeployments({ projectId }),
  });
});

coreRouter.post('/projects/:projectId/logs/ingest', (req: AuthenticatedRequest, res) => {
  const { projectId } = req.params;
  if (!store.canUserAccessProject(req.user!, projectId)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const { timestamp, service, level, message, trace_id, environment, incidentId } = req.body ?? {};
  if (typeof service !== 'string' || typeof message !== 'string') {
    return res.status(400).json({ error: 'Structured log requires service and message fields.' });
  }
  const created = store.addLog({
    projectId,
    incidentId: typeof incidentId === 'string' ? incidentId : undefined,
    timestamp: typeof timestamp === 'string' ? timestamp : new Date().toISOString(),
    service: service.trim(),
    level: ['ERROR', 'WARN', 'INFO', 'DEBUG'].includes(level) ? level : 'INFO',
    message: message.trim(),
    traceId: typeof trace_id === 'string' ? trace_id : undefined,
    environment: environment || 'staging',
    isSampleData: false,
  });
  broadcastRealtimeEvent({
    type: 'log.ingested',
    projectId,
    incidentId: created.incidentId,
    actorId: req.user!.userId,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceId: created.logId,
    summary: `Ingested ${created.level} log on ${created.service}`,
  });
  return res.status(201).json({ log: created });
});

coreRouter.get('/workspace/overview-data', (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const projects = store.getProjectsForUser(user);
  const projectIds = new Set(projects.map((p) => p.projectId));
  const incidents = store.getIncidentsForUser(user);
  const services = store.getServices().filter((s) => projectIds.has(s.projectId));
  const dependencies = store.getDependencies().filter((d) => projectIds.has(d.projectId));
  const deployments = store.getDeployments({}).filter((d) => projectIds.has(d.projectId));
  const logs = store.getLogs({}).filter((l) => projectIds.has(l.projectId));
  const traces = store.getTraces({}).filter((t) => projectIds.has(t.projectId));
  const metrics = store.getMetrics({}).filter((m) => projectIds.has(m.projectId));
  const hypotheses = store.getHypotheses().filter((h) => projectIds.has(h.projectId));
  const remediations = store.getRemediations().filter((r) => projectIds.has(r.projectId));
  const reproductions = store.getReproductionRuns().filter((r) => projectIds.has(r.projectId));
  const testRuns = store.getTestRuns({}).filter((t) => projectIds.has(t.projectId));
  const verifications = store.getVerifications().filter((v) => projectIds.has(v.projectId));
  const teamMembers = store.getUsers().map((u) => ({
    userId: u.userId,
    name: u.name,
    email: u.email,
    role: u.role,
    title: u.title,
    active: u.active ?? true,
  }));

  return res.json({
    projects,
    services,
    dependencies,
    incidents,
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
  });
});
