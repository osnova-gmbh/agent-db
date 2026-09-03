import type { TelemetryPort } from '@agentdb/application';

export function defineTelemetryAdapter(adapter: TelemetryPort): TelemetryPort {
  return adapter;
}

export {
  METRIC_NAMES,
  createMemoryTelemetry,
  recordApiOutcome,
  recordMetric,
  type MetricName,
} from './metrics.js';

export {
  createPrometheusTelemetry,
  PrometheusRegistry,
  MAX_SERIES_PER_METRIC,
  HISTOGRAM_BUCKETS_MS,
} from './prometheus-registry.js';

export {
  normalizeApiPath,
  sanitizeMetricLabels,
  metricObservationValue,
} from './metric-attributes.js';

export { createStructuredLogger, type StructuredLogRecord } from './structured-logging.js';

export {
  createMetricsServer,
  type MetricsServer,
  type MetricsServerOptions,
} from './metrics-server.js';

export {
  SENSITIVE_SENTINELS,
  redactString,
  redactUnknown,
  redactLogAttributes,
  isSensitiveKey,
} from './redaction.js';

export {
  createRuntimeTelemetry,
  parseMetricsListenTarget,
  startRuntimeTelemetry,
  stopRuntimeTelemetry,
  type RuntimeTelemetry,
  type RuntimeTelemetryOptions,
  type TelemetryExporterKind,
} from './runtime-telemetry.js';
