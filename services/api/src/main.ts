import type { ApiMessagingPort, MessageTracer } from '@agentdb/application';
import type {
  ApiArtifactTransferPort,
  ApiActionReviewPort,
  ApiMailboxQueuePort,
  ApiInvoiceReviewQueuePort,
  ApiQueueDeliveryPort,
  ApiRequestUnitOfWorkPort,
  StructuredLoggingPort,
  TelemetryPort,
} from '@agentdb/application';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  createRuntimePools,
  createProbeServer,
  parseProbePort,
  runProcessShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';
import { createAdminHttpServer } from './http.js';
import type { HttpAuthPorts } from './auth-edge.js';

export const API_SERVICE_KIND: RuntimeServiceKind = 'api';
export const API_RUNTIME_ROLES = [API_CORE_ROLE, API_QUEUE_ROLE] as const;

export interface ApiFactoryOptions {
  unitOfWork: ApiRequestUnitOfWorkPort;
  queueDelivery?: ApiQueueDeliveryPort;
  actionReview?: ApiActionReviewPort;
  mailboxQueue?: ApiMailboxQueuePort;
  messaging?: ApiMessagingPort;
  messageTracer?: MessageTracer;
  invoiceReviewQueue?: ApiInvoiceReviewQueuePort;
  artifacts: ApiArtifactTransferPort;
  telemetry: TelemetryPort;
  auth: HttpAuthPorts;
  adminPort: number;
  host?: string;
  logging?: StructuredLoggingPort;
  readiness?: () => Promise<{ dispatchFrozen: boolean }>;
}

export interface ApiServer {
  readonly kind: 'agentdb-api';
  readonly serving: false;
  listen(): Promise<void>;
  close(): Promise<void>;
  address(): string | undefined;
}

export function createApi(options: ApiFactoryOptions): ApiServer {
  const adminOptions: Parameters<typeof createAdminHttpServer>[0] = {
    unitOfWork: options.unitOfWork,
    ...(options.queueDelivery ? { queueDelivery: options.queueDelivery } : {}),
    ...(options.actionReview ? { actionReview: options.actionReview } : {}),
    ...(options.mailboxQueue ? { mailboxQueue: options.mailboxQueue } : {}),
    ...(options.messaging ? { messaging: options.messaging } : {}),
    ...(options.messageTracer ? { messageTracer: options.messageTracer } : {}),
    ...(options.invoiceReviewQueue ? { invoiceReviewQueue: options.invoiceReviewQueue } : {}),
    auth: options.auth,
    port: options.adminPort,
    artifacts: options.artifacts,
    telemetry: options.telemetry,
  };
  if (options.host) adminOptions.host = options.host;
  if (options.logging) {
    adminOptions.logging = (record) => {
      const outcome = record['outcome'] === 'failure' ? 'failure' : 'success';
      options.logging!.log({
        level: outcome === 'failure' ? 'warn' : 'info',
        message: outcome === 'failure' ? 'request failed' : 'request completed',
        service: 'agentdb-api',
        operation: String(record['path'] ?? 'request'),
        outcome,
        correlationId: String(record['correlationId'] ?? ''),
        durationMs: Number(record['durationMs'] ?? 0),
        ...(typeof record['errorCode'] === 'string'
          ? { attributes: { errorCode: record['errorCode'] } }
          : {}),
      });
    };
  }
  if (options.readiness) adminOptions.readiness = options.readiness;
  const admin = createAdminHttpServer(adminOptions);
  return Object.freeze({
    kind: 'agentdb-api',
    serving: false,
    listen: () => admin.listen(),
    close: () => admin.close(),
    address: () => admin.address(),
  });
}

export type { AgentDbError } from '@agentdb/contracts';
export { createAdminHttpServer, HttpCommandError } from './http.js';
export type { HttpAuthPorts } from './auth-edge.js';

export async function bootApiShell(
  options: {
    hold?: boolean;
    factory?: () => Promise<ApiServer>;
  } = {},
): Promise<() => void> {
  const probePort = parseProbePort(process.env['AGENTDB_API_PROBE_PORT'], 'AGENTDB_API_PROBE_PORT');
  const pools = createRuntimePools({
    service: API_SERVICE_KIND,
    onError: () => {
      process.stderr.write('api database connection unavailable\n');
    },
  });
  const probes = createProbeServer({ service: API_SERVICE_KIND, pools, port: probePort });
  let product: ApiServer | undefined;
  return runProcessShell({
    service: API_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
      if (options.factory) {
        product = await options.factory();
        await product.listen();
      }
    },
    onStop: async () => {
      const results = await Promise.allSettled([product?.close(), probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('api shutdown failed');
      }
    },
  });
}
