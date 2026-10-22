import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { TelemetryPort } from '@agentdb/application';

/** Fixed labels only: no paths, resource identifiers, request bodies or credentials. */
export function createApiTiming(telemetry?: TelemetryPort) {
  const record = (name: string, attributes: Record<string, string | number>) => {
    try {
      telemetry?.record(name, attributes);
    } catch {
      /* observational only */
    }
  };
  const histogram = telemetry ? monitorEventLoopDelay({ resolution: 20 }) : undefined;
  histogram?.enable();
  let utilization = performance.eventLoopUtilization();
  const timer = histogram
    ? setInterval(() => {
        if (Number.isFinite(histogram.mean))
          record('api.event_loop_delay_ms', { value: histogram.mean / 1e6 });
        const now = performance.eventLoopUtilization();
        record('api.event_loop_utilization', {
          value: performance.eventLoopUtilization(now, utilization).utilization,
        });
        utilization = now;
        histogram.reset();
      }, 1000)
    : undefined;
  timer?.unref();
  return {
    async measure<T>(phase: 'authentication', operation: () => Promise<T>): Promise<T> {
      const started = performance.now();
      let outcome = 'error';
      try {
        const result = await operation();
        outcome = 'success';
        return result;
      } finally {
        record('api.phase_ms', { phase, outcome, value: performance.now() - started });
      }
    },
    serialize(body: unknown): string | undefined {
      const started = performance.now();
      let outcome = 'error';
      try {
        const result = JSON.stringify(body);
        outcome = 'success';
        return result;
      } finally {
        record('api.phase_ms', {
          phase: 'serialization',
          outcome,
          value: performance.now() - started,
        });
      }
    },
    close(): void {
      if (timer) clearInterval(timer);
      histogram?.disable();
    },
  };
}
