// pg-boss tables are shared by every tenant and have no row-level security.
// A job payload may therefore carry identifiers only, never tenant content.
// Every queue AgentDB writes to is pinned here; the adapter rejects anything else.

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

/** Every payload value is a string matching one of these anchored shapes. */
export const QUEUE_PAYLOAD_VALUE_TYPES = Object.freeze({
  uuid: `^${UUID}$`,
  'work-business-key': `^work:${UUID}$`,
  'action-business-key': `^action:${UUID}$`,
  'transition-version': '^[1-9][0-9]{0,18}$',
  'legacy-dispatch-job-id': `^agentdb-dispatch-${UUID}$`,
  'work-queue-name': `^agentdb\\.work(?:\\.${UUID})?$`,
  'publication-kind': '^queue\\.publication$',
  'action-dispatch-kind': '^dispatch$',
  'action-reconcile-kind': '^reconcile$',
  'action-review-kind': '^review$',
  'mailbox-scan-kind': '^scan$',
  'mailbox-attachment-kind': '^attachment$',
  'sha256-hex': '^[0-9a-f]{64}$',
  // Client-supplied mailbox references (RFC 5322 Message-ID, provider attachment
  // handle), bounded to 512 by the API and core.mailbox_attachment_jobs. These are
  // opaque to AgentDB and are the one known place a caller could smuggle text.
  'external-reference': '^[^\\u0000-\\u001f\\u007f]{1,512}$',
  'maintenance-artifact-orphans-kind': '^artifact_orphans$',
  'maintenance-failed-work-kind': '^failed_work$',
  'maintenance-tenant-purge-kind': '^tenant_purge$',
} as const);

export type QueuePayloadValueType = keyof typeof QUEUE_PAYLOAD_VALUE_TYPES;

export interface QueuePayloadFamily {
  readonly family: string;
  readonly queuePattern: string;
  readonly required: Readonly<Record<string, QueuePayloadValueType>>;
  readonly optional: Readonly<Record<string, QueuePayloadValueType>>;
}

function family(
  name: string,
  queuePattern: string,
  required: Record<string, QueuePayloadValueType>,
  optional: Record<string, QueuePayloadValueType> = {},
): QueuePayloadFamily {
  return Object.freeze({
    family: name,
    queuePattern,
    required: Object.freeze(required),
    optional: Object.freeze(optional),
  });
}

/** Queue family -> exact payload keys. Changing this table is a reviewed decision. */
export const QUEUE_PAYLOAD_CONTRACT: readonly QueuePayloadFamily[] = Object.freeze([
  // core.queue_name_for_pool: admission.ts and bind-new.ts work dispatch.
  family('work.dispatch', `^agentdb\\.work\\.${UUID}$`, {
    dispatchId: 'uuid',
    businessKey: 'work-business-key',
  }),
  // Legacy coordinator publication of core.outbox_messages 'queue.publication' rows.
  family(
    'work.legacy-publication',
    `^agentdb\\.work(?:\\.${UUID})?$`,
    {
      kind: 'publication-kind',
      dispatchId: 'uuid',
      jobId: 'legacy-dispatch-job-id',
      queueName: 'work-queue-name',
      workItemId: 'uuid',
    },
    { runId: 'uuid', taskId: 'uuid' },
  ),
  family('action.dispatch', '^agentdb\\.action\\.dispatch$', {
    tenantId: 'uuid',
    actionId: 'uuid',
    kind: 'action-dispatch-kind',
    transitionVersion: 'transition-version',
    businessKey: 'action-business-key',
  }),
  family('action.reconcile', '^agentdb\\.action\\.reconcile$', {
    tenantId: 'uuid',
    actionId: 'uuid',
    kind: 'action-reconcile-kind',
    transitionVersion: 'transition-version',
    businessKey: 'action-business-key',
  }),
  family('action.review', `^agentdb\\.action\\.review\\.${UUID}$`, {
    tenantId: 'uuid',
    actionId: 'uuid',
    kind: 'action-review-kind',
    transitionVersion: 'transition-version',
    businessKey: 'action-business-key',
  }),
  family('invoice.review', `^agentdb\\.invoice\\.review\\.${UUID}\\.[0-9a-f]{64}$`, {
    tenantId: 'uuid',
    invocationId: 'uuid',
  }),
  family('timer', '^agentdb\\.timer$', { tenantId: 'uuid', timerId: 'uuid', waitId: 'uuid' }),
  family('message.outbound', '^agentdb\\.message\\.outbound\\.[0-9a-f]{64}$', {
    deliveryId: 'uuid',
  }),
  family('discovery.scan', `^agentdb\\.discovery\\.scan\\.${UUID}\\.${UUID}$`, {
    tenantId: 'uuid',
    sourceId: 'uuid',
    kind: 'mailbox-scan-kind',
  }),
  family('discovery.attachment', `^agentdb\\.discovery\\.attachment\\.${UUID}\\.${UUID}$`, {
    tenantId: 'uuid',
    sourceId: 'uuid',
    kind: 'mailbox-attachment-kind',
    eventId: 'sha256-hex',
    messageId: 'external-reference',
    attachmentRef: 'external-reference',
  }),
  family('maintenance.artifact-orphans', '^agentdb\\.maintenance\\.artifact_orphans$', {
    kind: 'maintenance-artifact-orphans-kind',
  }),
  family('maintenance.failed-work', '^agentdb\\.maintenance\\.failed_work$', {
    kind: 'maintenance-failed-work-kind',
  }),
  family('maintenance.tenant-purge', '^agentdb\\.maintenance\\.tenant_purge$', {
    kind: 'maintenance-tenant-purge-kind',
  }),
]);

const compiledTypes = new Map<string, RegExp>(
  Object.entries(QUEUE_PAYLOAD_VALUE_TYPES).map(([name, source]) => [name, new RegExp(source)]),
);
const compiledFamilies = QUEUE_PAYLOAD_CONTRACT.map((entry) => ({
  entry,
  queue: new RegExp(entry.queuePattern),
}));

export class QueuePayloadContractError extends Error {
  constructor(detail: string) {
    super(`queue payload contract: ${detail}`);
    this.name = 'QueuePayloadContractError';
  }
}

/** Returns a reason the payload violates the family, or undefined when it conforms. */
function violation(entry: QueuePayloadFamily, data: Record<string, unknown>): string | undefined {
  const keys = Object.keys(data);
  for (const key of keys) {
    if (!Object.hasOwn(entry.required, key) && !Object.hasOwn(entry.optional, key)) {
      return `unknown key ${JSON.stringify(key.slice(0, 64))}`;
    }
  }
  for (const key of Object.keys(entry.required)) {
    if (!Object.hasOwn(data, key)) return `missing key ${key}`;
  }
  for (const key of keys) {
    const type = entry.required[key] ?? entry.optional[key];
    const value = data[key];
    if (typeof value !== 'string') return `key ${key} must be a string identifier`;
    if (!type || !compiledTypes.get(type)?.test(value)) return `key ${key} must be ${type}`;
  }
  return undefined;
}

/**
 * Throws unless `data` is an id-only payload allowed for `queue`. Never echoes
 * payload values in the error, which could themselves be the leaked content.
 */
export function assertQueuePayload(queue: string, data: unknown): void {
  if (typeof queue !== 'string' || queue.length > 200) {
    throw new QueuePayloadContractError('invalid queue name');
  }
  const families = compiledFamilies.filter(({ queue: pattern }) => pattern.test(queue));
  if (families.length === 0) throw new QueuePayloadContractError('unknown queue');
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new QueuePayloadContractError('payload must be a plain object');
  }
  const prototype = Object.getPrototypeOf(data) as unknown;
  if (prototype !== Object.prototype && prototype !== null) {
    throw new QueuePayloadContractError('payload must be a plain object');
  }
  if (Object.getOwnPropertySymbols(data).length > 0) {
    throw new QueuePayloadContractError('payload must not carry symbol keys');
  }
  const record = data as Record<string, unknown>;
  const reasons = families.map(({ entry }) => violation(entry, record));
  if (reasons.some((reason) => reason === undefined)) return;
  const detail = families.map(({ entry }, i) => `${entry.family}: ${reasons[i]}`).join('; ');
  throw new QueuePayloadContractError(detail);
}
