import { GoogleGenAI, Type } from '@google/genai';
import type {
  DeploymentRecord,
  Hypothesis,
  Incident,
  LogRecord,
  MetricSeries,
  RemediationProposal,
  TraceSpan,
} from '../../src/types/incidentpilot.ts';
import { REPRODUCTION_SCENARIOS } from '../data/sampleSeed.ts';

export interface StructuredInvestigationOutput {
  incident_id: string;
  status: 'investigation_complete' | 'inconclusive';
  overall_result: 'probable_root_cause_identified' | 'inconclusive_insufficient_evidence';
  summary: string;
  hypotheses: Array<{
    title: string;
    explanation: string;
    affected_service: string;
    confidence: 'high' | 'medium' | 'low' | 'insufficient_evidence';
    confidence_explanation: string;
    supporting_evidence: string[];
    contradictory_evidence: string[];
    evidence_references: string[];
    recommended_next_step: string;
  }>;
  inspected_sources: string[];
  unavailable_sources: string[];
  assumptions: string[];
  limitations: string[];
}

export interface StructuredRemediationOutput {
  remediation_type: RemediationProposal['remediationType'];
  title: string;
  description: string;
  explanation: string;
  expected_result: string;
  side_effects: string[];
  risk_level: 'low' | 'medium' | 'high';
  file_path: string;
  original_code: string;
  proposed_code: string;
  test_requirements: string[];
}

export class AIProviderError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'AI_PROVIDER_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getAIProviderStatus() {
  const provider = process.env.AI_PROVIDER || 'gemini';
  const model = process.env.AI_MODEL || 'gemini-4-hydrogen';
  const apiKey = process.env.GEMINI_API_KEY;
  const isConfigured = Boolean(apiKey && apiKey.trim().length > 0 && apiKey !== 'MY_GEMINI_API_KEY');
  return {
    provider,
    model,
    isConfigured,
  };
}

function getGeminiClient(): { ai: GoogleGenAI; model: string } {
  const status = getAIProviderStatus();
  if (!status.isConfigured) {
    throw new AIProviderError(
      'Live AI provider is not configured. Set GEMINI_API_KEY in Settings > Secrets, or run Sample Simulation Mode for sample scenarios.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, model: status.model };
}

export async function runLiveAIInvestigation(input: {
  incident: Incident;
  serviceName: string;
  logs: LogRecord[];
  metrics: MetricSeries[];
  traces: TraceSpan[];
  deployments: DeploymentRecord[];
}): Promise<StructuredInvestigationOutput> {
  const { ai, model } = getGeminiClient();

  const evidenceBundle = {
    incident: {
      incidentId: input.incident.incidentId,
      title: input.incident.title,
      description: input.incident.description,
      severity: input.incident.severity,
      environment: input.incident.environment,
      affectedService: input.serviceName,
      detectedAt: input.incident.detectedAt,
    },
    logs: input.logs.slice(0, 30),
    metrics: input.metrics.map((m) => ({
      service: m.service,
      metricName: m.metricName,
      unit: m.unit,
      threshold: m.threshold,
      points: m.points,
    })),
    traces: input.traces.slice(0, 25),
    deployments: input.deployments.slice(0, 10),
  };

  const hasSufficientEvidence =
    input.logs.length > 0 || input.metrics.length > 0 || input.traces.length > 0;

  const systemInstruction = `You are IncidentPilot AI, a rigorous root-cause incident investigator.
Rules:
1. Distinguish strictly between observed facts and hypotheses. Never invent logs, metrics, or trace spans not present in the provided evidence bundle.
2. A deployment occurring before an incident is a timing correlation, NOT proof of causation. Explain that distinction explicitly.
3. Always report contradictory evidence and limitations.
4. If the evidence bundle lacks enough telemetry to support a reliable hypothesis, set overall_result to "inconclusive_insufficient_evidence", status to "inconclusive", and explain what telemetry is missing.
5. Never claim a fix or recovery occurred.`;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Investigate this software incident strictly from the provided telemetry bundle:\n${JSON.stringify(
        evidenceBundle,
        null,
        2
      )}\nTelemetry present: ${hasSufficientEvidence}`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            incident_id: { type: Type.STRING },
            status: { type: Type.STRING },
            overall_result: { type: Type.STRING },
            summary: { type: Type.STRING },
            hypotheses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  affected_service: { type: Type.STRING },
                  confidence: { type: Type.STRING },
                  confidence_explanation: { type: Type.STRING },
                  supporting_evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                  contradictory_evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                  evidence_references: { type: Type.ARRAY, items: { type: Type.STRING } },
                  recommended_next_step: { type: Type.STRING },
                },
                required: [
                  'title',
                  'explanation',
                  'affected_service',
                  'confidence',
                  'confidence_explanation',
                  'supporting_evidence',
                  'contradictory_evidence',
                  'recommended_next_step',
                ],
              },
            },
            inspected_sources: { type: Type.ARRAY, items: { type: Type.STRING } },
            unavailable_sources: { type: Type.ARRAY, items: { type: Type.STRING } },
            assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'incident_id',
            'status',
            'overall_result',
            'summary',
            'hypotheses',
            'inspected_sources',
            'unavailable_sources',
            'assumptions',
            'limitations',
          ],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new AIProviderError('AI provider returned an empty response.', 502, 'AI_EMPTY_RESPONSE');
    }

    const parsed = JSON.parse(rawText) as StructuredInvestigationOutput;
    if (!parsed || !Array.isArray(parsed.hypotheses) || !parsed.summary) {
      throw new AIProviderError('AI provider returned malformed investigation JSON.', 502, 'AI_INVALID_JSON');
    }
    return parsed;
  } catch (error) {
    if (error instanceof AIProviderError) throw error;
    const message = error instanceof Error ? error.message : 'Unknown Gemini API error';
    throw new AIProviderError(`Live AI investigation failed: ${message}`, 502, 'AI_UPSTREAM_ERROR');
  }
}

export async function runLiveAIRemediationProposal(input: {
  incident: Incident;
  hypothesis: Hypothesis;
  serviceName: string;
}): Promise<StructuredRemediationOutput> {
  const { ai, model } = getGeminiClient();

  if (input.hypothesis.confidenceLevel === 'insufficient_evidence') {
    throw new AIProviderError(
      'Cannot generate a remediation patch when the hypothesis has insufficient evidence. Collect additional telemetry first.',
      400,
      'INSUFFICIENT_EVIDENCE_FOR_PATCH'
    );
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: `Generate a safe, reviewable remediation proposal (never auto-deploy) for:\nIncident: ${input.incident.title}\nService: ${input.serviceName}\nConfirmed/Active Hypothesis: ${input.hypothesis.title}\nExplanation: ${input.hypothesis.explanation}\nSupporting Evidence: ${input.hypothesis.supportingEvidence.join('; ')}`,
      config: {
        systemInstruction:
          'You are IncidentPilot AI Remediation Architect. Produce a concrete, minimal-risk remediation proposal with original vs proposed code/config diff and required verification tests. Do not fabricate test execution results.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            remediation_type: { type: Type.STRING },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            explanation: { type: Type.STRING },
            expected_result: { type: Type.STRING },
            side_effects: { type: Type.ARRAY, items: { type: Type.STRING } },
            risk_level: { type: Type.STRING },
            file_path: { type: Type.STRING },
            original_code: { type: Type.STRING },
            proposed_code: { type: Type.STRING },
            test_requirements: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'remediation_type',
            'title',
            'description',
            'explanation',
            'expected_result',
            'side_effects',
            'risk_level',
            'file_path',
            'original_code',
            'proposed_code',
            'test_requirements',
          ],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new AIProviderError('AI provider returned an empty remediation response.', 502, 'AI_EMPTY_RESPONSE');
    }
    const parsed = JSON.parse(rawText) as StructuredRemediationOutput;
    if (!parsed.title || !parsed.proposed_code) {
      throw new AIProviderError('AI provider returned incomplete remediation schema.', 502, 'AI_INVALID_JSON');
    }
    return parsed;
  } catch (error) {
    if (error instanceof AIProviderError) throw error;
    const message = error instanceof Error ? error.message : 'Unknown Gemini API error';
    throw new AIProviderError(`Live AI remediation generation failed: ${message}`, 502, 'AI_UPSTREAM_ERROR');
  }
}

/**
 * Explicit Sample Simulation Mode (used ONLY when user explicitly selects Sample Simulation
 * on synthetic scenarios without live AI credentials).
 */
export function runSampleSimulationInvestigation(input: {
  incident: Incident;
  serviceName: string;
  logs: LogRecord[];
  metrics: MetricSeries[];
  traces: TraceSpan[];
  deployments: DeploymentRecord[];
}): StructuredInvestigationOutput {
  const hasEvidence = input.logs.length > 0 || input.metrics.length > 0 || input.traces.length > 0;
  const scenario = REPRODUCTION_SCENARIOS.find((s) => s.scenarioId === input.incident.scenarioId);

  if (!hasEvidence || input.incident.incidentId === 'INC-006') {
    return {
      incident_id: input.incident.incidentId,
      status: 'inconclusive',
      overall_result: 'inconclusive_insufficient_evidence',
      summary:
        'SAMPLE SIMULATION: Investigation inconclusive — insufficient telemetry evidence to identify a reliable root cause without distributed traces or thread profiles.',
      hypotheses: [
        {
          title: 'Insufficient Telemetry — Probable Bottleneck Requires Instrumentation',
          explanation:
            'Observed symptoms exist, but monitoring telemetry is incomplete across downstream spans.',
          affected_service: input.serviceName,
          confidence: 'insufficient_evidence',
          confidence_explanation:
            'Investigation inconclusive: insufficient evidence to identify a reliable root cause.',
          supporting_evidence: input.logs.map((l) => `${l.service}: ${l.message}`),
          contradictory_evidence: ['Missing distributed trace spans and granular runtime metrics'],
          evidence_references: input.logs.map((l) => l.logId),
          recommended_next_step: 'Enable OpenTelemetry tracing and collect additional evidence before proposing a patch.',
        },
      ],
      inspected_sources: [
        `Logs (${input.logs.length})`,
        `Metrics (${input.metrics.length} series)`,
        `Traces (${input.traces.length} spans)`,
      ],
      unavailable_sources: ['Full OpenTelemetry span coverage', 'Live production host profiles'],
      assumptions: ['Sample workspace simulation mode active'],
      limitations: ['Insufficient telemetry prevents high-confidence diagnosis'],
    };
  }

  const supporting: string[] = [
    ...input.logs.slice(0, 3).map((l) => `[${l.level}] ${l.service}: ${l.message}`),
    ...input.metrics
      .filter((m) => m.points.some((p) => p.isAnomaly))
      .map((m) => `Metric ${m.metricName} exceeded threshold ${m.threshold}${m.unit}`),
    ...input.traces
      .filter((t) => t.status !== 'ok')
      .map((t) => `Trace span ${t.serviceName} (${t.operationName}) took ${t.durationMs}ms [${t.status}]`),
  ];

  const deployNotes = input.deployments.map(
    (d) => `Deployment ${d.version} (${d.commitId}) at ${d.deployedAt} is correlated in timing (not automatic proof of causation).`
  );

  return {
    incident_id: input.incident.incidentId,
    status: 'investigation_complete',
    overall_result: 'probable_root_cause_identified',
    summary: `SAMPLE SIMULATION: ${scenario ? scenario.groundTruthCause : `Evidence correlates ${input.serviceName} failure with observed log and metric anomalies.`}`,
    hypotheses: [
      {
        title: scenario ? scenario.title : `${input.serviceName} Fault Condition`,
        explanation: scenario
          ? scenario.groundTruthCause
          : `Telemetry indicates degradation in ${input.serviceName} matching incident description.`,
        affected_service: input.serviceName,
        confidence: supporting.length >= 2 ? 'high' : 'medium',
        confidence_explanation: `Supported by ${supporting.length} correlated telemetry records across logs/metrics/traces.`,
        supporting_evidence: supporting.length > 0 ? supporting : [input.incident.description],
        contradictory_evidence: deployNotes,
        evidence_references: [
          ...input.logs.map((l) => l.logId),
          ...input.traces.map((t) => t.spanId),
        ],
        recommended_next_step: scenario
          ? `Run controlled reproduction scenario ${scenario.scenarioId}`
          : 'Run controlled failure reproduction in isolated sandbox',
      },
    ],
    inspected_sources: [
      `Structured Logs (${input.logs.length})`,
      `Metric Series (${input.metrics.length})`,
      `Distributed Traces (${input.traces.length})`,
      `Deployments (${input.deployments.length})`,
    ],
    unavailable_sources: ['Live production cluster access (Sample Mode)'],
    assumptions: ['Running deterministic sample scenario analysis'],
    limitations: ['Generated from synthetic sample telemetry; not live AI inference'],
  };
}

export function runSampleSimulationRemediation(input: {
  incident: Incident;
  hypothesis: Hypothesis;
  serviceName: string;
}): StructuredRemediationOutput {
  const scenarioId = input.incident.scenarioId;
  if (scenarioId === 'INC-104') {
    return {
      remediation_type: 'code_correction',
      title: 'Decouple Stripe PSP Call from DB Transaction & Set 2000ms Bounded Timeout',
      description: 'Release PostgreSQL pool connections before calling Stripe external gateway and add circuit breaker protection.',
      explanation: 'Holding DB transactions open during slow synchronous payment gateway calls caused pool exhaustion under 40 RPS load.',
      expected_result: 'Peak DB pool utilization < 40% and Payment API p95 latency < 150ms.',
      side_effects: ['Payment retries beyond 2000ms enter async idempotent retry queue'],
      risk_level: 'low',
      file_path: 'src/payment/stripeCheckoutHandler.ts',
      original_code: 'await db.transaction(async (tx) => {\n  await tx.insertIntent(intent);\n  await stripe.charges.create(payload); // holds DB connection up to 5s\n});',
      proposed_code: 'const record = await db.insertIntentShortTx(intent); // <12ms DB lock\nawait stripe.charges.create(payload, { timeoutMs: 2000, maxRetries: 1, circuitBreaker: true });\nawait db.markIntentAuthorized(record.id);',
      test_requirements: ['INC-104 concurrency reproduction passes', 'Stripe timeout circuit-breaker unit test', 'Payment Service SLO health check'],
    };
  }
  if (scenarioId === 'INC-008') {
    return {
      remediation_type: 'configuration_correction',
      title: 'Restore API Gateway UPSTREAM_TIMEOUT_MS to 3000ms & Add Minimum Config Guard',
      description: 'Update staging gateway configuration from 50ms to 3000ms and enforce >=500ms schema validation.',
      explanation: 'Order service normal p95 latency is 135ms; 50ms timeout guarantees premature cancellation.',
      expected_result: 'Zero premature 504 timeouts on POST /orders.',
      side_effects: ['Slow upstream failures will wait up to 3000ms before returning 504'],
      risk_level: 'low',
      file_path: 'deploy/staging/gateway.env',
      original_code: 'UPSTREAM_TIMEOUT_MS=50\nRETRY_BUDGET=0',
      proposed_code: 'UPSTREAM_TIMEOUT_MS=3000\nMIN_UPSTREAM_TIMEOUT_MS=500\nRETRY_BUDGET=1',
      test_requirements: ['Config schema validation >= 500ms', '20x POST /orders integration check'],
    };
  }

  if (scenarioId === 'INC-003') {
    return {
      remediation_type: 'resource_configuration',
      title: 'Replace Unbounded Idempotency Map with Bounded LRU Cache (max=5000, TTL=15m)',
      description: 'Prevent monotonic V8 heap growth in order-service by bounding idempotency retention.',
      explanation: 'Unbounded Map retained every processed order indefinitely until container OOMKilled at 512MB.',
      expected_result: 'Heap RSS stabilizes below 220MB under continuous throughput.',
      side_effects: ['Idempotency keys older than 15 minutes are evicted from memory cache (still backed by DB constraint)'],
      risk_level: 'medium',
      file_path: 'src/orders/idempotencyCache.ts',
      original_code: 'const seenOrders = new Map<string, OrderReceipt>();\nexport function rememberOrder(id: string, r: OrderReceipt) {\n  seenOrders.set(id, r);\n}',
      proposed_code: 'const MAX_ENTRIES = 5000;\nconst seenOrders = new Map<string, { receipt: OrderReceipt; expiresAt: number }>();\nexport function rememberOrder(id: string, r: OrderReceipt) {\n  if (seenOrders.size >= MAX_ENTRIES) {\n    const oldestKey = seenOrders.keys().next().value;\n    if (oldestKey) seenOrders.delete(oldestKey);\n  }\n  seenOrders.set(id, { receipt: r, expiresAt: Date.now() + 900_000 });\n}',
      test_requirements: ['50,000-event memory soak test stays < 220MB', 'Idempotency hit test within 15m TTL'],
    };
  }

  return {
    remediation_type: 'code_correction',
    title: `Targeted Remediation for ${input.serviceName}: ${input.hypothesis.title}`,
    description: `Address identified root cause in ${input.serviceName} based on hypothesis "${input.hypothesis.title}".`,
    explanation: input.hypothesis.explanation,
    expected_result: `Eliminates failure mode observed in ${input.incident.incidentId} and restores SLO compliance.`,
    side_effects: ['Requires human approval and isolated regression test pass before deployment'],
    risk_level: 'medium',
    file_path: `src/${input.serviceName.toLowerCase().replace(/\s+/g, '-')}/handler.ts`,
    original_code: `// Existing behavior exhibiting ${input.incident.incidentId}\nexport async function handleRequest(ctx: Context) {\n  return await executeUnboundedWork(ctx);\n}`,
    proposed_code: `// Hardened handler with bounded resource & timeout guard\nexport async function handleRequest(ctx: Context) {\n  return await executeWithTimeoutAndPoolGuard(ctx, { timeoutMs: 2500 });\n}`,
    test_requirements: ['Original reproduction scenario re-run passes', 'Service health check passes', 'Regression suite passes'],
  };
}
