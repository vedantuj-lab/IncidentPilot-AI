import type { Incident, IncidentReport } from '../../src/types/incidentpilot.ts';
import { store } from '../store/persistence.ts';

export function buildIncidentReport(incident: Incident): IncidentReport | null {
  const project = store.getProjectById(incident.projectId);
  if (!project) return null;
  const affectedService = store.getServiceById(incident.serviceId);
  const timeline = store.getInvestigationSteps(incident.incidentId);
  const hypotheses = store.getHypotheses(incident.incidentId);
  const reproductions = store.getReproductionRuns(incident.incidentId);
  const remediations = store.getRemediations(incident.incidentId);
  const testRuns = store.getTestRuns({ incidentId: incident.incidentId });
  const verifications = store.getVerifications(incident.incidentId);
  const latestVerification = verifications[0];

  const remainingRisks = latestVerification?.remainingRisks?.length
    ? latestVerification.remainingRisks
    : incident.status === 'resolved_and_verified'
    ? ['None flagged during post-recovery verification']
    : ['Incident recovery has not yet been independently verified'];

  return {
    generatedAt: new Date().toISOString(),
    isSampleData: incident.isSampleData,
    incident,
    project,
    affectedService,
    timeline,
    hypotheses,
    reproductions,
    remediations,
    testRuns,
    verification: latestVerification,
    remainingRisks,
    finalStatus: incident.status,
  };
}

export function renderIncidentReportMarkdown(report: IncidentReport): string {
  const lines: string[] = [
    `# Incident Investigation Report: ${report.incident.incidentId}`,
    report.isSampleData ? `> **SAMPLE DATA — NOT LIVE PRODUCTION TELEMETRY**` : '',
    '',
    `- **Title:** ${report.incident.title}`,
    `- **Project:** ${report.project.projectName}`,
    `- **Affected Service:** ${report.affectedService?.serviceName || report.incident.serviceId}`,
    `- **Severity:** ${report.incident.severity}`,
    `- **Final Status:** ${report.finalStatus}`,
    `- **Environment:** ${report.incident.environment}`,
    `- **Detected At:** ${report.incident.detectedAt}`,
    `- **Generated At:** ${report.generatedAt}`,
    '',
    `## Original Symptoms`,
    report.incident.description || 'No description provided.',
    '',
    `## Investigation Timeline (${report.timeline.length} steps)`,
    ...report.timeline.map(
      (s) => `- **${s.startedAt}** [${s.status}] \`${s.toolUsed}\`: ${s.action} -> ${s.result}`
    ),
    '',
    `## Root-Cause Hypotheses (${report.hypotheses.length})`,
    ...report.hypotheses.flatMap((h) => [
      `### ${h.rank}. ${h.title} (Confidence: ${h.confidenceLevel})`,
      h.explanation,
      `- **Supporting Evidence:** ${h.supportingEvidence.join('; ') || 'None'}`,
      `- **Contradictory Evidence:** ${h.contradictoryEvidence.join('; ') || 'None'}`,
      '',
    ]),
    `## Reproduction Attempts (${report.reproductions.length})`,
    ...report.reproductions.map(
      (r) => `- **${r.runId}** [${r.environment}] -> **${r.resultStatus}** (${r.startedAt})`
    ),
    '',
    `## Remediation Proposals (${report.remediations.length})`,
    ...report.remediations.map(
      (rem) =>
        `- **${rem.remediationId}** (${rem.remediationType}, Risk: ${rem.riskLevel}, Approval: ${rem.approvalStatus}): ${rem.title}`
    ),
    '',
    `## Test Execution Results (${report.testRuns.length})`,
    ...report.testRuns.map(
      (t) => `- **${t.testName}** [${t.testType}]: **${t.status}** (${t.durationMs}ms)`
    ),
    '',
    `## Independent Recovery Verification`,
    report.verification
      ? `Status: **${report.verification.resultStatus}** — ${report.verification.summary}`
      : 'No independent recovery verification recorded yet.',
    '',
    `## Remaining Risks`,
    ...report.remainingRisks.map((r) => `- ${r}`),
  ];
  return lines.filter((l) => l !== undefined).join('\n');
}

export function findSimilarIncidents(target: Incident, candidatePool: Incident[]) {
  const targetLogs = store.getLogs({ incidentId: target.incidentId });
  const targetTokens = new Set(
    `${target.title} ${target.description} ${targetLogs.map((l) => l.message).join(' ')}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3)
  );

  return candidatePool
    .filter((c) => c.incidentId !== target.incidentId)
    .map((candidate) => {
      const cLogs = store.getLogs({ incidentId: candidate.incidentId });
      const cText = `${candidate.title} ${candidate.description} ${cLogs.map((l) => l.message).join(' ')}`.toLowerCase();
      let sharedKeywords = 0;
      const matchedTerms: string[] = [];
      for (const tok of targetTokens) {
        if (cText.includes(tok)) {
          sharedKeywords++;
          if (matchedTerms.length < 5) matchedTerms.push(tok);
        }
      }
      const sameService = candidate.serviceId === target.serviceId;
      const score = sharedKeywords * 12 + (sameService ? 25 : 0);
      const hypotheses = store.getHypotheses(candidate.incidentId);
      const remediations = store.getRemediations(candidate.incidentId);
      const tests = store.getTestRuns({ incidentId: candidate.incidentId });

      return {
        incident: candidate,
        similarityScore: Math.min(95, score),
        explanation: [
          sameService ? 'Affects the same service' : null,
          matchedTerms.length > 0 ? `Shared error/symptom terms: ${matchedTerms.join(', ')}` : null,
          'Note: Historical similarity is a diagnostic clue, not proof of identical root cause.',
        ]
          .filter(Boolean)
          .join('. '),
        previousHypotheses: hypotheses.slice(0, 2),
        previousRemediations: remediations.slice(0, 1),
        previousTestSummary: {
          total: tests.length,
          passed: tests.filter((t) => t.status === 'passed').length,
        },
      };
    })
    .filter((item) => item.similarityScore > 15)
    .sort((a, b) => b.similarityScore - a.similarityScore);
}
