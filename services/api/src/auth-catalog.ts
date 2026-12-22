import {
  HTTP_OPERATIONS,
  QUEUE_CLEANUP_HTTP_OPERATIONS,
  type HttpOperation,
} from '@agentdb/contracts';

const UUID = '[0-9a-f-]{36}';
const PROVIDER = '[a-z][a-z0-9_-]{0,63}';

function patternFor(path: string): RegExp {
  const escaped = path
    .replace(/\{tenantId\}/g, UUID)
    .replace(/\{definitionId\}/g, UUID)
    .replace(/\{installationId\}/g, UUID)
    .replace(/\{poolId\}/g, UUID)
    .replace(/\{runId\}/g, UUID)
    .replace(/\{callId\}/g, UUID)
    .replace(/\{grantId\}/g, UUID)
    .replace(/\{attemptId\}/g, UUID)
    .replace(/\{requestId\}/g, UUID)
    .replace(/\{executionId\}/g, UUID)
    .replace(/\{caseId\}/g, UUID)
    .replace(/\{intakeId\}/g, UUID)
    .replace(/\{processingId\}/g, UUID)
    .replace(/\{taskId\}/g, UUID)
    .replace(/\{workItemId\}/g, UUID)
    .replace(/\{waitId\}/g, UUID)
    .replace(/\{attentionId\}/g, UUID)
    .replace(/\{uploadId\}/g, UUID)
    .replace(/\{artifactId\}/g, UUID)
    .replace(/\{manifestId\}/g, UUID)
    .replace(/\{actionId\}/g, UUID)
    .replace(/\{sourceId\}/g, UUID)
    .replace(/\{jobId\}/g, UUID)
    .replace(/\{objectId\}/g, UUID)
    .replace(/\{(?:snapshotId|settingsVersionId|specializationVersionId|invoiceId)\}/g, UUID)
    .replace(/\{provider\}/g, PROVIDER);
  const keys = escaped.replace(
    /\{(?:moduleKey|resourceKey|commandKey|queryKey|actionKey)\}/g,
    '[a-z][a-z0-9._-]{1,95}',
  );
  return new RegExp(`^${keys}$`);
}

const CATALOG = [...HTTP_OPERATIONS, ...QUEUE_CLEANUP_HTTP_OPERATIONS].map((operation) => ({
  operation,
  pattern: patternFor(operation.path.replace(/\{(?:itemId|deliveryId)\}/g, '{workItemId}')),
}));

export function resolveHttpAuthClass(
  method: string,
  path: string,
): HttpOperation['auth'] | undefined {
  for (const entry of CATALOG) {
    if (entry.operation.method !== method) continue;
    if (entry.pattern.test(path)) return entry.operation.auth;
  }
  return undefined;
}

export function extractPathIds(path: string): Record<string, string> {
  const ids: Record<string, string> = {};
  const attempt = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\//.exec(path);
  if (attempt) ids.attemptId = attempt[1] ?? '';
  const execution = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\//.exec(path);
  if (execution) ids.executionId = execution[1] ?? '';
  const upload = /^\/v1\/artifact-uploads\/([0-9a-f-]{36})\//.exec(path);
  if (upload) ids.uploadId = upload[1] ?? '';
  const provider = /^\/v1\/provider-callbacks\/([a-z][a-z0-9_-]{0,63})$/.exec(path);
  if (provider) ids.provider = provider[1] ?? '';
  return ids;
}
