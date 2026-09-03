import type { AgentDbDeploymentConfig } from '@agentdb/deployment';
import {
  createRuntimeTelemetry,
  startRuntimeTelemetry,
  stopRuntimeTelemetry,
  type RuntimeTelemetry,
} from '@agentdb/observability';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';

function serviceVersion(): string {
  return RELEASE_MANIFEST.components.api;
}

export function buildServiceTelemetry(
  config: AgentDbDeploymentConfig,
  service: 'agentdb-api' | 'agentdb-coordinator',
): RuntimeTelemetry {
  return createRuntimeTelemetry({
    service,
    version: serviceVersion(),
    exporter: config.telemetry.exporter,
    ...(config.telemetry.endpoint ? { endpoint: config.telemetry.endpoint } : {}),
  });
}

export async function startServiceTelemetry(runtime: RuntimeTelemetry): Promise<void> {
  await startRuntimeTelemetry(runtime);
}

export async function stopServiceTelemetry(runtime: RuntimeTelemetry): Promise<void> {
  await stopRuntimeTelemetry(runtime);
}
