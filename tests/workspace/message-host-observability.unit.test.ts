import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatTraceparent,
  parseTraceparent,
  propagatingTracer,
  traceIdAsUuid,
} from '../../packages/application/src/index.ts';
import {
  deliveryFailureCode,
  notifyAttempt,
  type DeliveryAttempt,
} from '../../packages/database/src/messaging/delivery-observer.ts';
import { startMessageDeliveryHost } from '../../services/coordinator/src/message-delivery-host.ts';
import {
  attemptLogRecord,
  hostErrorClass,
  hostErrorCode,
  MessageHostMetrics,
  serveMetrics,
  startupErrorClass,
  writeHostLog,
} from '../../services/agentdb/src/message-host-metrics.ts';
import {
  parseTracingSettings,
  startHostTracing,
} from '../../services/agentdb/src/message-tracing.ts';

const TRACE = '0af7651916cd43dd8448eb211c80319c';
const PARENT = `00-${TRACE}-b7ad6b7169203331-01`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('W3C trace context', () => {
  it('parses version 00 values and rejects malformed or all-zero ones', () => {
    expect(parseTraceparent(PARENT)).toEqual({
      traceId: TRACE,
      spanId: 'b7ad6b7169203331',
      flags: '01',
    });
    for (const bad of [
      '01-' + PARENT.slice(3),
      PARENT.toUpperCase(),
      `00-${'0'.repeat(32)}-b7ad6b7169203331-01`,
      `00-${TRACE}-${'0'.repeat(16)}-01`,
      `${PARENT}-extra`,
      42,
    ])
      expect(parseTraceparent(bad)).toBeUndefined();
    expect(formatTraceparent(parseTraceparent(PARENT)!)).toBe(PARENT);
    expect(traceIdAsUuid(TRACE)).toBe('0af76519-16cd-43dd-8448-eb211c80319c');
  });

  it('propagates a child of a valid parent and starts a new trace otherwise', () => {
    const child = propagatingTracer.start('message.deliver', PARENT);
    expect(parseTraceparent(child.traceparent)).toMatchObject({ traceId: TRACE, flags: '01' });
    expect(child.traceparent).not.toBe(PARENT);
    const fresh = propagatingTracer.start('message.deliver', 'garbage');
    expect(parseTraceparent(fresh.traceparent)?.traceId).not.toBe(TRACE);
  });
});

describe('delivery observer', () => {
  it('maps failures to bounded codes and never lets an observer change delivery', () => {
    expect(deliveryFailureCode({ code: 'policy_denied' })).toBe('policy_denied');
    expect(deliveryFailureCode({ code: 'ECONNRESET', message: 'secret host' })).toBe('other');
    expect(deliveryFailureCode(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toBe(
      'deadline',
    );
    expect(deliveryFailureCode(new Error('delivery deadline'))).toBe('deadline');
    expect(() =>
      notifyAttempt(
        () => {
          throw new Error('observer broke');
        },
        {
          recipientId: 'r',
          messageId: 'm',
          deliveryId: 'd',
          attempt: 1,
          result: 'accepted',
          durationMs: 1,
        },
      ),
    ).not.toThrow();
  });
});

describe('delivery host metrics', () => {
  const attempt = (result: DeliveryAttempt['result'], code?: DeliveryAttempt['code']) => ({
    recipientId: 'storage-manager',
    messageId: 'm-1',
    deliveryId: 'd-1',
    attempt: 1,
    result,
    ...(code ? { code } : {}),
    durationMs: 250,
    traceId: TRACE,
  });

  it('serves every delivery-host series on loopback, failures counted by adapter code', async () => {
    const metrics = new MessageHostMetrics(
      () => ({
        recipients: [
          {
            recipientId: 'storage-manager',
            kind: 'storage',
            childStarts: 2,
            childFailures: { timeout: 1 },
            inFlight: 1,
            pending: 3,
            requests: { ok: 5, tls_policy: 1 },
          },
        ],
      }),
      () => 4,
    );
    metrics.workers = 1;
    metrics.recordAttempt(attempt('retry', 'overloaded'));
    metrics.recordAttempt(attempt('retry', 'overloaded'));
    metrics.recordAttempt(attempt('rejected', 'validation_failed'));
    metrics.recordAttempt(attempt('accepted'));
    metrics.recordHostError(hostErrorClass({ code: '57P01' }));
    metrics.recordObligations([
      { outcomes: { pending: 2, accepted: 1 }, oldestPendingAgeSeconds: 12 },
      { outcomes: { pending: 1 }, oldestPendingAgeSeconds: 30 },
    ]);
    const server = await serveMetrics(metrics, 0);
    try {
      expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/metrics$/);
      const text = await (await fetch(server.url)).text();
      for (const name of [
        'agentdb_message_obligations',
        'agentdb_message_oldest_pending_age_seconds',
        'agentdb_message_delivery_attempts_total',
        'agentdb_message_delivery_failures_total',
        'agentdb_message_delivery_duration_seconds',
        'agentdb_message_delivery_workers',
        'agentdb_message_host_errors_total',
        'agentdb_message_adapter_child_starts_total',
        'agentdb_message_adapter_child_failures_total',
        'agentdb_message_adapter_requests_in_flight',
        'agentdb_message_adapter_requests_pending',
        'agentdb_message_adapter_requests_total',
      ])
        expect(text).toContain(`# TYPE ${name} `);
      expect(text).toContain(
        'agentdb_message_delivery_failures_total{recipient_id="storage-manager",code="overloaded"} 2',
      );
      expect(text).toContain(
        'agentdb_message_delivery_failures_total{recipient_id="storage-manager",code="validation_failed"} 1',
      );
      expect(text).toContain('agentdb_message_obligations{outcome="pending"} 3');
      expect(text).toContain('agentdb_message_oldest_pending_age_seconds 30');
      expect(text).toContain('agentdb_message_delivery_workers 1');
      expect(text).toContain('agentdb_message_host_errors_total{class="database"} 1');
      expect(text).toContain(
        'agentdb_message_adapter_requests_total{recipient_id="storage-manager",result="tls_policy"} 1',
      );
      expect(text).toContain('agentdb_message_trace_export_errors_total 4');
      expect((await fetch(server.url.replace('/metrics', '/other'))).status).toBe(404);
    } finally {
      await server.close();
    }
  });

  it('reports the effective worker count as min(concurrency, delivery principals)', async () => {
    const registration = (principalId: string) => ({
      identity: {
        scope: 'tenant' as const,
        tenantId: 't',
        principalId,
        requestId: 'r',
        correlationId: 'c',
      },
      backend: { reconcile: async () => 0, runOne: async () => false },
    });
    const host = startMessageDeliveryHost({
      registrations: [registration('a')],
      concurrency: 4,
      pollIntervalMs: 10,
      onError: () => undefined,
    });
    expect(host.workers).toBe(1);
    await host.stop();
  });

  it('keeps intent input, receipts and credentials out of the host output', () => {
    const canaries = ['CANARY_INPUT_1f2e', 'CANARY_RECEIPT_9a8b', 'CANARY_CREDENTIAL_7c6d'];
    const written: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    const failure = Object.assign(
      new Error(`peer said ${canaries[0]} with token ${canaries[2]} and ${canaries[1]}`),
      { code: 'ECONNRESET', input: { question: canaries[0] }, receipt: { sig: canaries[1] } },
    );
    writeHostLog(
      attemptLogRecord({
        ...attempt('retry', deliveryFailureCode(failure)),
      }),
    );
    writeHostLog({ msg: 'host_error', error_class: hostErrorClass(failure) });
    writeHostLog({ msg: 'startup_failed', error_class: startupErrorClass(failure) });
    const output = written.join('');
    expect(output).toContain('"msg":"delivery_attempt"');
    expect(output).toContain('"code":"other"');
    for (const canary of canaries) expect(output).not.toContain(canary);
  });
});

describe('message host error classes', () => {
  it('classifies dispatcher, driver and command errors', () => {
    const stale = Object.assign(new Error('stale_attempt'), { code: 'stale_attempt' });
    expect(hostErrorClass(stale)).toBe('stale_attempt');
    expect(hostErrorClass(new Error('Connection terminated unexpectedly'))).toBe('database');
    expect(hostErrorClass(new Error('timeout exceeded when trying to connect'))).toBe('database');
    expect(hostErrorClass({ code: '42501' })).toBe('database');
    expect(hostErrorClass(new Error('anything else'))).toBe('other');
    expect(hostErrorClass(new Error('peer said Connection terminated'))).toBe('other');
  });

  it('names an error by a bounded token, never by its message', () => {
    const secret = 'canary-7f3a';
    expect(hostErrorCode(Object.assign(new Error(secret), { code: '42501' }))).toBe('42501');
    expect(hostErrorCode(Object.assign(new Error(secret), { code: 'ECONNRESET' }))).toBe(
      'ECONNRESET',
    );
    expect(hostErrorCode(Object.assign(new Error(secret), { code: 'version_conflict' }))).toBe(
      'version_conflict',
    );
    expect(hostErrorCode(Object.assign(new Error(secret), { code: `bad ${secret}` }))).toBe(
      'Error',
    );
    expect(hostErrorCode(new TypeError(secret))).toBe('TypeError');
    expect(hostErrorCode({ code: { nested: secret } })).toBeUndefined();
    expect(hostErrorCode('plain string')).toBeUndefined();
  });
});

describe('message host tracing', () => {
  it('validates the tracing block', () => {
    expect(parseTracingSettings(undefined)).toBeUndefined();
    expect(parseTracingSettings({ endpoint: null, sampleRatio: 1 })).toEqual({
      endpoint: null,
      sampleRatio: 1,
    });
    for (const bad of [
      { endpoint: 'https://127.0.0.1:4318/v1/traces', sampleRatio: 1 },
      { endpoint: 'http://collector.example:4318/v1/traces', sampleRatio: 1 },
      { endpoint: null, sampleRatio: 0 },
      { endpoint: null, sampleRatio: 1.5 },
      { endpoint: null, sampleRatio: 1, extra: true },
    ])
      expect(() => parseTracingSettings(bad)).toThrow();
  });

  it('exports admission and attempt spans under one trace to an OTLP receiver', async () => {
    const bodies: string[] = [];
    const receiver = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        bodies.push(`${request.url} ${Buffer.concat(chunks).toString('utf8')}`);
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end('{}');
      });
    });
    await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
    const port = (receiver.address() as AddressInfo).port;
    try {
      const tracing = startHostTracing({
        endpoint: `http://127.0.0.1:${port}/v1/traces`,
        sampleRatio: 1,
      });
      const admission = tracing.tracer.start('message.accept', PARENT, {
        'cogit.message_id': 'm-1',
      });
      expect(parseTraceparent(admission.traceparent)?.traceId).toBe(TRACE);
      const delivery = tracing.tracer.start('message.deliver', admission.traceparent);
      expect(delivery.traceId).toBe(TRACE);
      delivery.end({ 'cogit.result': 'accepted' });
      admission.end();
      await tracing.shutdown(5000);
      const exported = bodies.join('\n');
      expect(exported).toContain('/v1/traces');
      expect(exported).toContain('message.accept');
      expect(exported).toContain('message.deliver');
      expect(exported).toContain('agentdb-message-host');
      expect(tracing.exportErrors()).toBe(0);
    } finally {
      await new Promise<void>((resolve) => receiver.close(() => resolve()));
    }
  });

  it('creates spans that propagate IDs and exports nothing without an endpoint', async () => {
    const tracing = startHostTracing({ endpoint: null, sampleRatio: 1 });
    const span = tracing.tracer.start('message.deliver', PARENT);
    expect(parseTraceparent(span.traceparent)?.traceId).toBe(TRACE);
    span.end();
    await tracing.shutdown(1000);
    expect(tracing.exportErrors()).toBe(0);
  });

  it('counts export errors without failing the caller', async () => {
    const tracing = startHostTracing({ endpoint: 'http://127.0.0.1:9/v1/traces', sampleRatio: 1 });
    const span = tracing.tracer.start('message.deliver', PARENT);
    expect(() => span.end()).not.toThrow();
    await tracing.shutdown(6000);
    expect(tracing.exportErrors()).toBeGreaterThanOrEqual(1);
  }, 15000);
});
