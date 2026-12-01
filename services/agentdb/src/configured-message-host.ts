import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  createApiMessaging,
  createExternalMessageBackend,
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

interface HostSettings {
  adapterModule: string;
  nativeLimits: MessagingLimits;
  externalLimits: OutboundLimits;
  deliveryPrincipals: Array<{ tenantId: string; principalId: string }>;
  concurrency: number;
  pollIntervalMs: number;
}
interface InstalledAdapters {
  nativeRecipients?: readonly MessageRecipient[];
  externalRecipients: readonly ExternalMessageRecipient[];
  close?(): Promise<void>;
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
  const config = assertValidDeploymentConfig(loadDeploymentConfig({ scope: 'api' }));
  const loaded = (await import(
    pathToFileURL(resolve(settings.adapterModule)).href
  )) as InstalledAdapters & { createAdapters?: () => Promise<InstalledAdapters> };
  const adapters =
    typeof loaded.createAdapters === 'function' ? await loaded.createAdapters() : loaded;
  let api: ReturnType<typeof buildApiRuntime> | undefined;
  try {
    if (!Array.isArray(adapters.externalRecipients) || adapters.externalRecipients.length === 0)
      throw new Error('external recipient adapters required');
    const nativeIds = new Set(adapters.nativeRecipients?.map((r) => r.id) ?? []);
    if (adapters.externalRecipients.some((r) => nativeIds.has(r.id)))
      throw new Error('recipient is registered twice');
    let external: ReturnType<typeof createExternalMessageBackend> | undefined;
    api = buildApiRuntime(config, {
      messagingFactory(pool, queue) {
        const native = createApiMessaging(
          pool,
          queue,
          adapters.nativeRecipients ?? [],
          settings.nativeLimits,
        );
        external = createExternalMessageBackend(
          pool,
          queue,
          adapters.externalRecipients,
          settings.externalLimits,
        );
        const port = (recipient: string): ApiMessagingPort =>
          nativeIds.has(recipient) ? native : external!;
        return {
          capability: 'api-messaging',
          accept: (identity, intent) => port(intent.recipientId).accept(identity, intent),
          get: (identity, recipient, id) => port(recipient).get(identity, recipient, id),
          list: (identity, recipient, limit, after) =>
            port(recipient).list(identity, recipient, limit, after),
          cancel: (identity, recipient, id, message) =>
            port(recipient).cancel(identity, recipient, id, message),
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
      close: async () => {
        try {
          await api!.stop();
        } finally {
          await adapters.close?.();
        }
      },
    };
  } catch (error) {
    try {
      await api?.stop();
    } finally {
      await adapters.close?.();
    }
    throw error;
  }
}
