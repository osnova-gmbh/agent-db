import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  createRuntimeTelemetry,
  parseMetricsListenTarget,
  SENSITIVE_SENTINELS,
} from '../../packages/observability/src/index.ts';

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('missing test port');
  }
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

describe('runtime telemetry wiring', () => {
  it('parses prometheus listen targets from host:port endpoints', () => {
    expect(parseMetricsListenTarget('127.0.0.1:9090')).toEqual({ host: '127.0.0.1', port: 9090 });
    expect(parseMetricsListenTarget('http://0.0.0.0:9100/metrics')).toEqual({
      host: '0.0.0.0',
      port: 9100,
    });
  });

  it('creates in-process telemetry for none exporter', () => {
    const runtime = createRuntimeTelemetry({
      service: 'agentdb-api',
      version: '0.0.0-test',
      exporter: 'none',
    });
    runtime.telemetry.record('api.errors', { path: '/v1/queries', status: 500, code: 'unknown' });
    expect(runtime.logging.capability).toBe('structured-logging');
    expect(runtime.metricsServer).toBeUndefined();
  });

  it('keeps nothing per record without an exporter', () => {
    const runtime = createRuntimeTelemetry({
      service: 'agentdb-message-host',
      version: '0.0.0-test',
      exporter: 'none',
    });
    const attributes = { lane: 'write', poolState: 'idle' };
    // A long-running process records millions of events; none of them may be retained.
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 500_000; i++) runtime.telemetry.record('db.request', attributes);
    globalThis.gc?.();
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(16 * 1024 * 1024);
    expect(runtime.renderMetrics()).toBe('');
  });

  it('starts prometheus metrics server for prometheus exporter', async () => {
    const port = await freePort();
    const runtime = createRuntimeTelemetry({
      service: 'agentdb-coordinator',
      version: '0.0.0-test',
      exporter: 'prometheus',
      endpoint: `127.0.0.1:${port}`,
    });
    await runtime.metricsServer!.listen();
    runtime.telemetry.record('outbox.backlog', { value: 2 });
    const response = await fetch(`http://127.0.0.1:${port}/metrics`);
    const body = await response.text();
    expect(body).toContain('outbox_backlog');
    expect(body).not.toContain(SENSITIVE_SENTINELS.token);
    await runtime.metricsServer!.close();
  });
});
