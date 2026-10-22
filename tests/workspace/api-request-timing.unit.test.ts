import { describe, expect, it } from 'vitest';
import { createApiTiming } from '../../services/api/src/request-timing.ts';
import { createMemoryTelemetry } from '../../packages/observability/src/metrics.ts';

describe('fixed-label API timing', () => {
  it('preserves authentication and serialization results and errors without retaining data', async () => {
    const telemetry = createMemoryTelemetry();
    const timing = createApiTiming(telemetry.port);
    try {
      expect(await timing.measure('authentication', async () => 'secret identity')).toBe(
        'secret identity',
      );
      await expect(
        timing.measure('authentication', async () => {
          throw new Error('secret token');
        }),
      ).rejects.toThrow('secret token');
      expect(timing.serialize({ payload: 'private invoice' })).toBe(
        '{"payload":"private invoice"}',
      );
      expect(() => timing.serialize(1n)).toThrow();
      expect(telemetry.events.map((event) => event.attributes.outcome)).toEqual([
        'success',
        'error',
        'success',
        'error',
      ]);
      expect(JSON.stringify(telemetry.events)).not.toMatch(/secret|private|invoice|payload/);
    } finally {
      timing.close();
    }
  });
  it('does not let an exporter failure alter a completed operation', async () => {
    const timing = createApiTiming({
      capability: 'redacted-telemetry',
      record: () => {
        throw new Error('exporter');
      },
    });
    try {
      expect(await timing.measure('authentication', async () => 7)).toBe(7);
      expect(timing.serialize({ done: true })).toBe('{"done":true}');
    } finally {
      timing.close();
    }
  });
});
