import type { IntegrationConfig } from '../../src/types/incidentpilot.ts';
import { validateSafeExternalUrl } from '../security/permissions.ts';
import { getAIProviderStatus } from './aiProvider.ts';
import { checkDockerAvailability } from './sandboxRunner.ts';

export async function testIntegrationConnection(config: IntegrationConfig): Promise<IntegrationConfig> {
  const now = new Date().toISOString();

  if (config.provider === 'gemini_ai') {
    const aiStatus = getAIProviderStatus();
    if (!aiStatus.isConfigured) {
      return {
        ...config,
        connectionStatus: 'configuration_required',
        configurationStatus: 'missing_credentials',
        lastCheckedAt: now,
        lastError: 'GEMINI_API_KEY is not configured in server environment.',
      };
    }
    return {
      ...config,
      connectionStatus: 'connected',
      configurationStatus: 'configured',
      lastCheckedAt: now,
      lastError: undefined,
    };
  }

  if (config.provider === 'docker') {
    const docker = await checkDockerAvailability();
    return {
      ...config,
      connectionStatus: docker.available ? 'connected' : 'unavailable',
      configurationStatus: docker.available ? 'configured' : 'missing_credentials',
      lastCheckedAt: now,
      lastError: docker.available ? undefined : docker.detail,
    };
  }

  if (config.provider === 'github') {
    const token = process.env.GITHUB_TOKEN;
    const repo = config.endpointOrRepo?.trim();
    if (!token || !repo) {
      return {
        ...config,
        connectionStatus: 'configuration_required',
        configurationStatus: 'missing_credentials',
        lastCheckedAt: now,
        lastError: 'Requires server-side GITHUB_TOKEN and repository owner/name.',
      };
    }
    try {
      const resp = await fetch(`https://api.github.com/repos/${encodeURIComponent(repo.split('/')[0] || '')}/${encodeURIComponent(repo.split('/')[1] || '')}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'IncidentPilot-AI',
        },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.status === 401 || resp.status === 403) {
        return {
          ...config,
          connectionStatus: 'authentication_failed',
          configurationStatus: 'configured',
          lastCheckedAt: now,
          lastError: `GitHub returned HTTP ${resp.status}. Verify read-only token scope.`,
        };
      }
      if (!resp.ok) {
        return {
          ...config,
          connectionStatus: 'error',
          configurationStatus: 'configured',
          lastCheckedAt: now,
          lastError: `GitHub API returned HTTP ${resp.status}.`,
        };
      }
      return {
        ...config,
        connectionStatus: 'connected',
        configurationStatus: 'configured',
        lastCheckedAt: now,
        lastError: undefined,
      };
    } catch (err) {
      return {
        ...config,
        connectionStatus: 'unavailable',
        configurationStatus: 'configured',
        lastCheckedAt: now,
        lastError: err instanceof Error ? err.message : 'GitHub probe failed',
      };
    }
  }

  if (config.provider === 'prometheus' || config.provider === 'opentelemetry' || config.provider === 'otel_demo') {
    const endpoint =
      config.endpointOrRepo?.trim() ||
      (config.provider === 'prometheus' ? process.env.PROMETHEUS_URL : process.env.OTEL_EXPORTER_OTLP_ENDPOINT);

    if (!endpoint) {
      return {
        ...config,
        connectionStatus: 'not_connected',
        configurationStatus: 'missing_credentials',
        lastCheckedAt: now,
        lastError: 'No collector or query endpoint configured. Using Sample Workspace telemetry.',
      };
    }

    const urlCheck = validateSafeExternalUrl(endpoint);
    if (!urlCheck.valid) {
      return {
        ...config,
        connectionStatus: 'error',
        configurationStatus: 'configured',
        lastCheckedAt: now,
        lastError: urlCheck.error,
      };
    }

    try {
      const targetUrl =
        config.provider === 'prometheus'
          ? `${endpoint.replace(/\/+$/, '')}/api/v1/status/buildinfo`
          : endpoint;
      const resp = await fetch(targetUrl, { signal: AbortSignal.timeout(4000) });
      if (!resp.ok) {
        return {
          ...config,
          connectionStatus: 'error',
          configurationStatus: 'configured',
          lastCheckedAt: now,
          lastError: `Endpoint returned HTTP ${resp.status}`,
        };
      }
      return {
        ...config,
        connectionStatus: 'connected',
        configurationStatus: 'configured',
        lastCheckedAt: now,
        lastError: undefined,
      };
    } catch (err) {
      return {
        ...config,
        connectionStatus: 'unavailable',
        configurationStatus: 'configured',
        lastCheckedAt: now,
        lastError: err instanceof Error ? err.message : 'Connection failed',
      };
    }
  }

  return {
    ...config,
    connectionStatus: config.endpointOrRepo ? 'configuration_required' : 'not_connected',
    lastCheckedAt: now,
    lastError: 'Optional benchmark/chaos adapter not active in sample workspace.',
  };
}
