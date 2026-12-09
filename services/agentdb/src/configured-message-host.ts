import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  createApiMessaging,
  createExternalMessageBackend,
  createReceiptSigner,
  applyMessageRetention,
  CommandError,
  type MessageRecipient,
  type ExternalMessageRecipient,
  type MessagingLimits,
  type OutboundLimits,
} from '@agentdb/database';
import type { ApiMessagingPort, RequestIdentity } from '@agentdb/application';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';
import { buildApiRuntime } from './wiring/api-runtime.js';
import type { InstalledMessageHost } from './message-host.js';
import { parseTracingSettings, startHostTracing, type TracingSettings } from './message-tracing.js';
import {
  spendLogRecord,
  attemptLogRecord,
  MessageHostMetrics,
  writeHostLog,
  type AdapterStats,
} from './message-host-metrics.js';

interface HostSettings {
  adapterModule: string;
  // retentionSeconds may be omitted; retentionDays (default 90) supplies it.
  nativeLimits: Omit<MessagingLimits, 'retentionSeconds'> & { retentionSeconds?: number };
  externalLimits: Omit<OutboundLimits, 'retentionSeconds'> & { retentionSeconds?: number };
  deliveryPrincipals: Array<{ tenantId: string; principalId: string }>;
  concurrency: number;
  pollIntervalMs: number;
  /** Days to keep delivered messages and receipts before the scheduled purge (default 90). */
  retentionDays?: number;
  /** Optional ML-DSA-65 delivery-receipt signing; the PKCS#8 PEM key file is operator-supplied. */
  receiptSigning?: { kid: string; privateKeyFile: string };
  /** Optional loopback port for GET /metrics; 0 picks a free port. */
  metricsPort?: number;
  /** OpenTelemetry export; omitted means propagation only. */
  tracing?: TracingSettings;
}
interface InstalledAdapters {
  nativeRecipients?: readonly MessageRecipient[];
  externalRecipients: readonly ExternalMessageRecipient[];
  close?(): Promise<void>;
  stats?(): AdapterStats;
}

/** Load operator-installed adapter code; no path or module comes from network input. */
export async function createMessageHost(): Promise<InstalledMessageHost> {
  const file = process.env['AGENTDB_MESSAGE_HOST_CONFIG'];
  if (!file) throw new Error('AGENTDB_MESSAGE_HOST_CONFIG required');
  const settings = JSON.parse(await readFile(file, 'utf8')) as HostSettings;
  if (
    typeof settings.adapterModule !== 'string' ||
    !Array.isArray(settings.deliveryPrincipals) ||
    settings.deliveryPrincipals.length === 0 ||
    settings.deliveryPrincipals.length > 10000
  )
    throw new Error('explicit message host configuration required');
  const retention = applyMessageRetention(
    settings.retentionDays,
    settings.nativeLimits,
    settings.externalLimits,
  );
  if (
    settings.metricsPort !== undefined &&
    (!Number.isSafeInteger(settings.metricsPort) ||
      settings.metricsPort < 0 ||
      settings.metricsPort > 65535)
  )
    throw new Error('metricsPort must be a port number');
  const tracingSettings = parseTracingSettings(settings.tracing);
  const signing = settings.receiptSigning;
  if (
    signing !== undefined &&
    (typeof signing.kid !== 'string' || typeof signing.privateKeyFile !== 'string')
  )
    throw new Error('receipt signing requires kid and privateKeyFile');
  const receiptSigner = signing
    ? createReceiptSigner({
        kid: signing.kid,
        privateKey: await readFile(resolve(signing.privateKeyFile), 'utf8'),
      })
    : undefined;
  const config = assertValidDeploymentConfig(loadDeploymentConfig({ scope: 'api' }));
  const loaded = (await import(
    pathToFileURL(resolve(settings.adapterModule)).href
  )) as InstalledAdapters & { createAdapters?: () => Promise<InstalledAdapters> };
  const adapters =
    typeof loaded.createAdapters === 'function' ? await loaded.createAdapters() : loaded;
  const tracing = startHostTracing(tracingSettings);
  const metrics = new MessageHostMetrics(
    () => (typeof adapters.stats === 'function' ? adapters.stats() : undefined),
    () => tracing.exportErrors(),
  );
  const observer = (attempt: Parameters<MessageHostMetrics['recordAttempt']>[0]) => {
    metrics.recordAttempt(attempt);
    writeHostLog(attemptLogRecord(attempt));
  };
  let api: ReturnType<typeof buildApiRuntime> | undefined;
  try {
    if (!Array.isArray(adapters.externalRecipients) || adapters.externalRecipients.length === 0)
      throw new Error('external recipient adapters required');
    const nativeIds = new Set(adapters.nativeRecipients?.map((r) => r.id) ?? []);
    if (adapters.externalRecipients.some((r) => nativeIds.has(r.id)))
      throw new Error('recipient is registered twice');
    let external: ReturnType<typeof createExternalMessageBackend> | undefined;
    let wakeDelivery: (() => void) | undefined;
    api = buildApiRuntime(config, {
      messageTracer: tracing.tracer,
      messagingFactory(pool, queue) {
        const native = createApiMessaging(
          pool,
          queue,
          adapters.nativeRecipients ?? [],
          retention.native,
          {
            spendObserver: (event) => {
              metrics.recordSpendEvent(event);
              writeHostLog(spendLogRecord(event));
            },
          },
        );
        external = createExternalMessageBackend(
          pool,
          queue,
          adapters.externalRecipients,
          retention.external,
          {
            ...(receiptSigner ? { receiptSigner } : {}),
            tracer: tracing.tracer,
            observer,
            onEnqueued: () => wakeDelivery?.(),
          },
        );
        const port = (recipient: string): ApiMessagingPort =>
          nativeIds.has(recipient) ? native : external!;
        return {
          capability: 'api-messaging',
          accept: (identity, intent, context) =>
            port(intent.recipientId).accept(identity, intent, context),
          get: (identity, recipient, id, context) =>
            port(recipient).get(identity, recipient, id, context),
          list: (identity, recipient, limit, after) =>
            port(recipient).list(identity, recipient, limit, after),
          cancel: (identity, recipient, id, message, context) =>
            port(recipient).cancel(identity, recipient, id, message, context),
        };
      },
    });
    await api.start();
    if (!external) {
      throw new CommandError('internal_error', 'message host unavailable');
    }
    const identities: RequestIdentity[] = settings.deliveryPrincipals.map((p) => ({
      scope: 'tenant',
      tenantId: p.tenantId,
      principalId: p.principalId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    }));
    return {
      registrations: identities.map((identity) => ({ identity, backend: external! })),
      concurrency: settings.concurrency,
      pollIntervalMs: settings.pollIntervalMs,
      metrics,
      ...(settings.metricsPort !== undefined ? { metricsPort: settings.metricsPort } : {}),
      obligations: (identity) => external!.obligations(identity),
      spend: (identity) => external!.spend(identity),
      setDeliveryWake: (wake) => {
        wakeDelivery = wake;
      },
      close: async () => {
        try {
          await api!.stop();
        } finally {
          try {
            await adapters.close?.();
          } finally {
            await tracing.shutdown(5000);
          }
        }
      },
    };
  } catch (error) {
    try {
      await api?.stop();
    } finally {
      try {
        await adapters.close?.();
      } finally {
        await tracing.shutdown(1000);
      }
    }
    throw error;
  }
}
