import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { availableParallelism } from 'node:os';
import {
  createApiMessaging,
  createExternalMessageBackend,
  createReceiptSigner,
  createReceiptSignerPool,
  applyMessageRetention,
  CommandError,
  type MessageRecipient,
  type ExternalMessageRecipient,
  type MessagingLimits,
  type OutboundLimits,
} from '@agentdb/database';
import type { Pool } from 'pg';
import type {
  ApiMessagingPort,
  ApiTransactionalQueuePort,
  RequestIdentity,
} from '@agentdb/application';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';
import { buildApiRuntime } from './wiring/api-runtime.js';
import type { InstalledMessageHost } from './message-host.js';
import { parseBatchingSettings } from './message-batching.js';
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
  /**
   * Batched outbox for external recipients (migration 260). Off unless `enabled: true`;
   * then every bound is required. Native recipients keep their per-message path.
   */
  batching?: unknown;
}
interface InstalledAdapters {
  nativeRecipients?: readonly MessageRecipient[];
  externalRecipients: readonly ExternalMessageRecipient[];
  close?(): Promise<void>;
  stats?(): AdapterStats;
}

/**
 * The host's messaging port, routed by recipient id: native recipients admit native work as
 * their admission principal, external recipients go through the shared outbox. Both write
 * on the queue API role; the outbox through its SECURITY DEFINER commands (core.outbox_*).
 * Native task reads use the core API pool, as before.
 */
export function composeHostMessaging(
  queuePool: Pool,
  queue: ApiTransactionalQueuePort,
  corePool: Pool,
  nativeRecipients: readonly MessageRecipient[],
  externalRecipients: readonly ExternalMessageRecipient[],
  limits: { native: MessagingLimits; external: OutboundLimits },
  options: {
    native?: Omit<NonNullable<Parameters<typeof createApiMessaging>[4]>, 'readPool'>;
    external?: Parameters<typeof createExternalMessageBackend>[4];
  } = {},
): { port: ApiMessagingPort; external: ReturnType<typeof createExternalMessageBackend> } {
  const nativeIds = new Set(nativeRecipients.map((r) => r.id));
  const native = createApiMessaging(queuePool, queue, nativeRecipients, limits.native, {
    ...options.native,
    readPool: corePool,
  });
  const external = createExternalMessageBackend(
    queuePool,
    queue,
    externalRecipients,
    limits.external,
    options.external,
  );
  const port = (recipient: string): ApiMessagingPort =>
    nativeIds.has(recipient) ? native : external;
  return {
    external,
    port: {
      capability: 'api-messaging',
      accept: (identity, intent, context) =>
        port(intent.recipientId).accept(identity, intent, context),
      get: (identity, recipient, id, context) =>
        port(recipient).get(identity, recipient, id, context),
      list: (identity, recipient, limit, after) =>
        port(recipient).list(identity, recipient, limit, after),
      cancel: (identity, recipient, id, message, context) =>
        port(recipient).cancel(identity, recipient, id, message, context),
    },
  };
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
  const batching = parseBatchingSettings(settings.batching);
  const signing = settings.receiptSigning;
  if (
    signing !== undefined &&
    (typeof signing.kid !== 'string' || typeof signing.privateKeyFile !== 'string')
  )
    throw new Error('receipt signing requires kid and privateKeyFile');
  // Batched delivery signs ML-DSA-65 receipts on worker threads: about 0.8 ms of CPU each
  // would otherwise run on the event loop that drives every delivery.
  const signerPool =
    signing && batching
      ? createReceiptSignerPool({
          kid: signing.kid,
          privateKey: await readFile(resolve(signing.privateKeyFile), 'utf8'),
          size: Math.min(4, Math.max(1, availableParallelism() - 1)),
        })
      : undefined;
  const receiptSigner =
    signerPool ??
    (signing
      ? createReceiptSigner({
          kid: signing.kid,
          privateKey: await readFile(resolve(signing.privateKeyFile), 'utf8'),
        })
      : undefined);
  const closeSigner = async () => {
    await signerPool?.close();
  };
  // The dispatcher's wake-up, attached once it starts; admissions call it per batch.
  let wake: (identity: RequestIdentity) => void = () => undefined;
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
      messagingFactory(pool, queue, readPool) {
        const composed = composeHostMessaging(
          pool,
          queue,
          readPool,
          adapters.nativeRecipients ?? [],
          adapters.externalRecipients,
          retention,
          {
            native: {
              spendObserver: (event) => {
                metrics.recordSpendEvent(event);
                writeHostLog(spendLogRecord(event));
              },
            },
            external: {
              ...(receiptSigner ? { receiptSigner } : {}),
              tracer: tracing.tracer,
              observer,
              ...(batching
                ? {
                    batching: {
                      admitWindowMs: batching.admitWindowMs,
                      admitBatch: batching.admitBatch,
                      onAdmitted: (identity: RequestIdentity) => wake(identity),
                    },
                  }
                : {}),
              onEnqueued: () => wakeDelivery?.(),
            },
          },
        );
        external = composed.external;
        return composed.port;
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
      ...(batching
        ? {
            batching: {
              limits: {
                claimBatch: batching.claimBatch,
                inflightPerCaller: batching.inflightPerCaller,
                inflightTotal: batching.inflightTotal,
                inflightPerRecipient: batching.inflightPerRecipient,
              },
              registrations: identities.map((identity) => ({ identity, backend: external! })),
              attach(listener: (identity: RequestIdentity) => void) {
                wake = listener;
              },
            },
          }
        : {}),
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
          // Queued admission batches commit before the API and its pool stop.
          await external!.drain();
          await api!.stop();
        } finally {
          try {
            await adapters.close?.();
          } finally {
            try {
              await closeSigner();
            } finally {
              await tracing.shutdown(5000);
            }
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
        try {
          await closeSigner();
        } finally {
          await tracing.shutdown(1000);
        }
      }
    }
    throw error;
  }
}
