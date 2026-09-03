import { describe, expect, it } from 'vitest';
import {
  METRIC_NAMES,
  createMemoryTelemetry,
  recordApiOutcome,
  recordMetric,
} from '../../packages/observability/src/index.ts';

describe('M5 named operational metrics', () => {
  it('records API, outbox, queue, and recovery metric names', () => {
    const memory = createMemoryTelemetry();
    recordApiOutcome(memory.port, { path: '/v1/queries', status: 503, latencyMs: 12 });
    recordApiOutcome(memory.port, { path: '/v1/runs/x', status: 403, latencyMs: 4 });
    recordMetric(memory.port, METRIC_NAMES.outboxBacklog, { value: 2 });
    recordMetric(memory.port, METRIC_NAMES.queueLag, { value: 1 });
    recordMetric(memory.port, METRIC_NAMES.unknownAction, { value: 1 });
    recordMetric(memory.port, METRIC_NAMES.componentDrift, { value: 1 });
    const names = memory.events.map((event) => event.name);
    expect(names).toContain(METRIC_NAMES.apiLatency);
    expect(names).toContain(METRIC_NAMES.apiErrors);
    expect(names).toContain(METRIC_NAMES.apiDenials);
    expect(names).toContain(METRIC_NAMES.outboxBacklog);
    expect(names).toContain(METRIC_NAMES.queueLag);
    expect(names).toContain(METRIC_NAMES.unknownAction);
    expect(names).toContain(METRIC_NAMES.componentDrift);
    expect(Object.keys(METRIC_NAMES).length).toBeGreaterThanOrEqual(16);
  });
});
