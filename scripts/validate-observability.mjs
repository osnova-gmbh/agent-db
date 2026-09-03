import { createHash, randomUUID } from 'node:crypto';
import {
  METRIC_NAMES,
  SENSITIVE_SENTINELS,
  createPrometheusTelemetry,
  createStructuredLogger,
  recordApiOutcome,
  recordMetric,
} from '../packages/observability/dist/index.js';

export const GATES = ['metrics-exported', 'structured-redaction', 'bounded-labels'];

function sha256(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

const checks = {
  async 'metrics-exported'() {
    const telemetry = createPrometheusTelemetry();
    recordApiOutcome(telemetry.port, { path: '/v1/queries', status: 202, latencyMs: 7 });
    recordApiOutcome(telemetry.port, { path: '/v1/runs/x', status: 403, latencyMs: 3 });
    for (const name of Object.values(METRIC_NAMES)) {
      recordMetric(telemetry.port, name, { value: 1, queue: 'semantic', component: 'api' });
    }
    const rendered = telemetry.render();
    if (!rendered.includes('api_latency_ms')) {
      throw new Error('api latency metric missing from prometheus export');
    }
    if (!rendered.includes('outbox_backlog')) {
      throw new Error('outbox backlog metric missing from prometheus export');
    }
    if (!rendered.includes('queue_lag')) {
      throw new Error('queue lag metric missing from prometheus export');
    }
    if (!rendered.includes('action_unknown')) {
      throw new Error('unknown action metric missing from prometheus export');
    }
    for (const sentinel of Object.values(SENSITIVE_SENTINELS)) {
      if (rendered.includes(sentinel)) {
        throw new Error('prometheus export leaked sentinel value');
      }
    }
    return { metricBytes: rendered.length, metricFamilies: Object.keys(METRIC_NAMES).length };
  },

  async 'structured-redaction'() {
    const lines = [];
    const logger = createStructuredLogger({
      service: 'agentdb-api',
      version: 'gate-g',
      write: (line) => lines.push(line),
    });
    logger.log({
      level: 'info',
      message: `token ${SENSITIVE_SENTINELS.token} accepted`,
      service: 'ignored',
      operation: 'submitQuery',
      outcome: 'success',
      requestId: randomUUID(),
      correlationId: randomUUID(),
      durationMs: 12,
      attributes: {
        credential: SENSITIVE_SENTINELS.credential,
        artifactBody: SENSITIVE_SENTINELS.artifactBody,
        hiddenReasoning: SENSITIVE_SENTINELS.hiddenReasoning,
        email: SENSITIVE_SENTINELS.personalData,
      },
    });
    const serialized = lines.join('\n');
    for (const sentinel of Object.values(SENSITIVE_SENTINELS)) {
      if (serialized.includes(sentinel)) {
        throw new Error('structured log leaked sentinel value');
      }
    }
    const parsed = JSON.parse(lines[0] ?? '{}');
    if (!parsed.service || !parsed.operation || !parsed.outcome || !parsed.requestId) {
      throw new Error('structured log missing required schema fields');
    }
    return { logLines: lines.length, digest: sha256(serialized) };
  },

  async 'bounded-labels'() {
    const telemetry = createPrometheusTelemetry({ maxSeriesPerMetric: 2 });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'semantic' });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'maintenance' });
    recordMetric(telemetry.port, METRIC_NAMES.queueClaim, { queue: 'timer' });
    if (telemetry.registry.seriesCount(METRIC_NAMES.queueClaim) > 2) {
      throw new Error('metric label cardinality was not bounded');
    }
    const rendered = telemetry.render();
    if (rendered.includes('tenantId=') || rendered.includes('principalId=')) {
      throw new Error('high-cardinality labels leaked into prometheus export');
    }
    return { queueClaimSeries: telemetry.registry.seriesCount(METRIC_NAMES.queueClaim) };
  },
};

async function main() {
  for (const gate of GATES) {
    const started = Date.now();
    try {
      const evidence = await checks[gate]();
      process.stdout.write(
        `${JSON.stringify({ gate, status: 'PASS', durationMs: Date.now() - started, evidence })}\n`,
      );
    } catch (error) {
      process.stdout.write(
        `${JSON.stringify({
          gate,
          status: 'FAIL',
          durationMs: Date.now() - started,
          error: error instanceof Error ? error.message : String(error),
        })}\n`,
      );
      process.exitCode = 1;
      return;
    }
  }
}

await main();
