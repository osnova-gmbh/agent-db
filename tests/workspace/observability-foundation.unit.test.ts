import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  HISTOGRAM_BUCKETS_MS,
  MAX_SERIES_PER_METRIC,
  METRIC_NAMES,
  SENSITIVE_SENTINELS,
  createMemoryTelemetry,
  createMetricsServer,
  createPrometheusTelemetry,
  createStructuredLogger,
  normalizeApiPath,
  recordApiOutcome,
  recordMetric,
  sanitizeMetricLabels,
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

describe('observability prometheus registry', () => {
  it('covers all required metric families with deterministic rendering', () => {
    const telemetry = createPrometheusTelemetry();
    recordApiOutcome(telemetry.port, {
      path: '/v1/queries',
      status: 200,
      latencyMs: 12,
    });
    recordMetric(telemetry.port, METRIC_NAMES.outboxBacklog, { value: 3 });
    recordMetric(telemetry.port, METRIC_NAMES.queueLag, { queue: 'semantic', value: 2 });
    recordMetric(telemetry.port, METRIC_NAMES.unknownAction, { value: 1 });
    recordMetric(telemetry.port, METRIC_NAMES.componentDrift, { component: 'api', value: 1 });
    const rendered = telemetry.render();
    expect(rendered).toContain('# TYPE api_latency_ms histogram');
    expect(rendered).toContain('# TYPE outbox_backlog gauge');
    expect(rendered).toContain('# TYPE queue_lag gauge');
    expect(rendered).toContain('# TYPE action_unknown counter');
    expect(rendered).toContain('path="/v1/queries"');
    expect(rendered).toContain('queue="semantic"');
    expect(rendered).toContain(`le="${HISTOGRAM_BUCKETS_MS[0]}"`);
    expect(rendered).toMatch(/api_latency_ms_count\{path="\/v1\/queries",status="200"\} 1/);
  });

  it('normalizes arbitrary paths and rejects unbounded labels', () => {
    const path = normalizeApiPath('/v1/runs/550e8400-e29b-41d4-a716-446655440000');
    expect(path).toBe('/v1/runs/{id}');
    expect(normalizeApiPath('/tenant-secret/path')).toBe('/other');
    const labels = sanitizeMetricLabels(METRIC_NAMES.apiErrors, {
      path: '/v1/runs/550e8400-e29b-41d4-a716-446655440000',
      status: 500,
      code: 'validation',
      tenantId: 'tenant-a',
      principalId: 'principal-b',
    });
    expect(labels).toEqual({
      path: '/v1/runs/{id}',
      status: '500',
      code: 'validation',
    });
    expect('tenantId' in labels).toBe(false);
  });

  it('bounds cardinality per metric family', () => {
    const telemetry = createPrometheusTelemetry({ maxSeriesPerMetric: 2 });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'semantic' });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'maintenance' });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'timer' });
    expect(telemetry.registry.seriesCount(METRIC_NAMES.queueClaim)).toBe(2);
    expect(MAX_SERIES_PER_METRIC).toBeGreaterThan(0);
  });

  it('keeps memory telemetry for compatibility', () => {
    const memory = createMemoryTelemetry();
    recordApiOutcome(memory.port, { path: '/v1/queries', status: 503, latencyMs: 9 });
    expect(memory.events.map((event) => event.name)).toContain(METRIC_NAMES.apiLatency);
  });
});

describe('observability structured logging', () => {
  it('emits one redacted JSON line with required schema fields', () => {
    const lines: string[] = [];
    const logger = createStructuredLogger({
      service: 'agentdb-api',
      version: '0.0.0-test',
      write: (line) => lines.push(line),
    });
    logger.log({
      level: 'info',
      message: `accepted query with token ${SENSITIVE_SENTINELS.token}`,
      service: 'ignored',
      operation: 'submitQuery',
      outcome: 'success',
      durationMs: 42,
      requestId: 'req-1',
      correlationId: 'corr-1',
      attributes: {
        status: 200,
        authorization: SENSITIVE_SENTINELS.credential,
        artifactBody: SENSITIVE_SENTINELS.artifactBody,
      },
    });
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed.service).toBe('agentdb-api');
    expect(parsed.version).toBe('0.0.0-test');
    expect(parsed.operation).toBe('submitQuery');
    expect(parsed.outcome).toBe('success');
    expect(parsed.durationMs).toBe(42);
    expect(parsed.requestId).toBe('req-1');
    expect(JSON.stringify(parsed)).not.toContain(SENSITIVE_SENTINELS.token);
    expect(JSON.stringify(parsed)).not.toContain(SENSITIVE_SENTINELS.credential);
    expect(JSON.stringify(parsed)).not.toContain(SENSITIVE_SENTINELS.artifactBody);
    expect(JSON.stringify(parsed)).not.toContain('stack');
  });

  it('redacts hidden reasoning and personal-data sentinels', () => {
    const lines: string[] = [];
    const logger = createStructuredLogger({
      service: 'agentdb-coordinator',
      version: '0.0.0-test',
      write: (line) => lines.push(line),
    });
    logger.log({
      level: 'warn',
      message: SENSITIVE_SENTINELS.hiddenReasoning,
      service: 'ignored',
      operation: 'reconcileAction',
      outcome: 'failure',
      attributes: {
        email: SENSITIVE_SENTINELS.personalData,
        hiddenReasoning: SENSITIVE_SENTINELS.hiddenReasoning,
      },
    });
    const serialized = lines[0] ?? '';
    expect(serialized).not.toContain(SENSITIVE_SENTINELS.hiddenReasoning);
    expect(serialized).not.toContain(SENSITIVE_SENTINELS.personalData);
  });
});

describe('observability metrics server', () => {
  it('serves prometheus text and closes gracefully', async () => {
    const telemetry = createPrometheusTelemetry();
    recordMetric(telemetry.port, METRIC_NAMES.outboxBacklog, { value: 1 });
    const port = await freePort();
    const server = createMetricsServer({ port, render: telemetry.render });
    await server.listen();
    const response = await fetch(`http://127.0.0.1:${port}/metrics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/text\/plain/);
    expect(await response.text()).toContain('outbox_backlog');
    await server.close();
    await expect(fetch(`http://127.0.0.1:${port}/metrics`)).rejects.toThrow();
  });

  it('surfaces listen failures explicitly', async () => {
    const telemetry = createPrometheusTelemetry();
    const port = await freePort();
    const first = createMetricsServer({ port, render: telemetry.render });
    await first.listen();
    const second = createMetricsServer({ port, render: telemetry.render });
    await expect(second.listen()).rejects.toThrow(/metrics server failed/);
    await first.close();
  });
});
