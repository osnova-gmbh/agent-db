import type { TelemetryPort } from '@agentdb/application';

export const METRIC_NAMES = {
  apiLatency: 'api.latency_ms',
  apiErrors: 'api.errors',
  apiDenials: 'api.authorization_denied',
  databaseDuration: 'database.duration_ms',
  databaseStatements: 'database.driver_statements',
  databasePool: 'database.pool_connections',
  apiPhase: 'api.phase_ms',
  apiEventLoopDelay: 'api.event_loop_delay_ms',
  apiEventLoopUtilization: 'api.event_loop_utilization',
  outboxBacklog: 'outbox.backlog',
  outboxRetries: 'outbox.retries',
  queueLag: 'queue.lag',
  queueClaim: 'queue.claim',
  queueHeartbeat: 'queue.heartbeat',
  queueExpiry: 'queue.expiry',
  queueDead: 'queue.dead',
  queueRedrive: 'queue.redrive',
  staleAttempt: 'attempt.stale',
  fencingRejected: 'attempt.fencing_rejected',
  longCase: 'case.long_running',
  longWait: 'wait.long_running',
  unknownAction: 'action.unknown',
  actionReconciliation: 'action.reconciliation',
  artifactFailure: 'artifact.failure',
  contextFailure: 'context.failure',
  migrationDrift: 'compatibility.migration_drift',
  componentDrift: 'compatibility.component_drift',
} as const;

export type MetricName = (typeof METRIC_NAMES)[keyof typeof METRIC_NAMES];

export function recordMetric(
  telemetry: TelemetryPort,
  name: MetricName,
  attributes: Readonly<Record<string, string | number | boolean>> = {},
): void {
  telemetry.record(name, attributes);
}

export function recordApiOutcome(
  telemetry: TelemetryPort,
  input: { path: string; status: number; latencyMs: number; code?: string },
): void {
  recordMetric(telemetry, METRIC_NAMES.apiLatency, {
    path: input.path,
    status: input.status,
    value: input.latencyMs,
  });
  if (input.status >= 400) {
    recordMetric(telemetry, METRIC_NAMES.apiErrors, {
      path: input.path,
      status: input.status,
      code: input.code ?? 'unknown',
    });
  }
  if (input.status === 401 || input.status === 403) {
    recordMetric(telemetry, METRIC_NAMES.apiDenials, {
      path: input.path,
      status: input.status,
    });
  }
}

export function createMemoryTelemetry(): {
  port: TelemetryPort;
  events: Array<{ name: string; attributes: Record<string, string | number | boolean> }>;
} {
  const events: Array<{ name: string; attributes: Record<string, string | number | boolean> }> = [];
  return {
    events,
    port: {
      capability: 'redacted-telemetry',
      record(name, attributes) {
        events.push({ name, attributes: { ...attributes } });
      },
    },
  };
}
