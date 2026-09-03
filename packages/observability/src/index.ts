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
