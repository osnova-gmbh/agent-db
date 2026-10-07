import { createHash } from 'node:crypto';
import type { ApiArtifactTransferPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const MAX_BYTES = 1048576;
const MAX_REFERENCES = 16;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY = '[a-z][a-z0-9._-]{1,95}';
const COMMAND_PATH = new RegExp(
  `^/v1/worker/attempts/(${UUID})/modules/(${KEY})/commands/(${KEY})$`,
);
const RESOURCE_PATH = new RegExp(`^/v1/data/(${KEY})(?:/(${UUID})/actions/(${KEY}))?$`);
const ENVELOPE_FIELDS = [
  'generation',
  'executionId',
  'moduleVersion',
  'artifactSha256',
  'exportVersion',
  'contractId',
  'input',
  'workerRequestId',
];

interface Commitment {
  artifactId: string;
  handle: string;
  sha256: string;
  byteLength: number;
}

function invalid(): never {
  throw new HttpCommandError('validation_failed', 'module evidence');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function envelope(body: unknown): Record<string, unknown> {
  const value = record(body);
  if (
    Object.keys(value).some((key) => !ENVELOPE_FIELDS.includes(key)) ||
    ENVELOPE_FIELDS.some((key) => !Object.hasOwn(value, key))
  )
    invalid();
  try {
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text, 'utf8') > 262144) invalid();
    // A detached JSON value prevents a caller changing input during artifact loading.
    return record(JSON.parse(text));
  } catch {
    invalid();
  }
}

function commitment(value: unknown, maxBytes: number): Commitment {
  const row = record(value);
  if (
    typeof row['artifactId'] !== 'string' ||
    !new RegExp(`^${UUID}$`).test(row['artifactId']) ||
    typeof row['handle'] !== 'string' ||
    !/^[^\x00-\x1f\x7f]{1,4096}$/.test(row['handle']) ||
    typeof row['sha256'] !== 'string' ||
    !/^[0-9a-f]{64}$/.test(row['sha256']) ||
    typeof row['byteLength'] !== 'number' ||
    !Number.isSafeInteger(row['byteLength']) ||
    row['byteLength'] < 1 ||
    row['byteLength'] > maxBytes ||
    typeof row['purpose'] !== 'string' ||
    row['purpose'].length < 1 ||
    row['purpose'].length > 128
  )
    invalid();
  return {
    artifactId: row['artifactId'],
    handle: row['handle'],
    sha256: row['sha256'],
    byteLength: row['byteLength'],
  };
}

function commitments(value: unknown): Commitment[] {
  const material = record(value);
  const maxBytes = material['maxBytes'];
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > MAX_BYTES
  )
    invalid();
  const rows = material['materials'];
  // Registered queries may repeat a reference for different evidence purposes.
  if (!Array.isArray(rows) || rows.length > 1024) invalid();
  const unique = new Map<string, Commitment>();
  const handles = new Map<string, Commitment>();
  let total = 0;
  for (const value of rows) {
    const row = commitment(value, maxBytes);
    const prior = unique.get(row.artifactId);
    const sameHandle = handles.get(row.handle);
    if (
      (prior &&
        (prior.handle !== row.handle ||
          prior.sha256 !== row.sha256 ||
          prior.byteLength !== row.byteLength)) ||
      (sameHandle && (sameHandle.sha256 !== row.sha256 || sameHandle.byteLength !== row.byteLength))
    )
      invalid();
    if (prior) continue;
    total += row.byteLength;
    if (unique.size >= MAX_REFERENCES || total > maxBytes) invalid();
    unique.set(row.artifactId, row);
    handles.set(row.handle, row);
  }
  return [...unique.values()];
}

async function load(row: Commitment, artifacts: ApiArtifactTransferPort): Promise<object> {
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    let count = 0;
    const body = await artifacts.get(row.handle);
    for await (const chunk of body) {
      if (!(chunk instanceof Uint8Array) || ++count > 4096) invalid();
      size += chunk.byteLength;
      if (size > row.byteLength) invalid();
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks, size);
    if (size !== row.byteLength || createHash('sha256').update(bytes).digest('hex') !== row.sha256)
      invalid();
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return { artifactId: row.artifactId, sha256: row.sha256, byteLength: row.byteLength, text };
  } catch {
    // Provider exceptions can include credentials or storage locations.
    invalid();
  }
}

/** Resolve immutable artifact commitments outside transactions, then recheck them in SQL. */
export async function handleModuleEvidence(input: {
  method: string;
  path: string;
  body: unknown;
  identity: RequestIdentity;
  idempotencyKey: string;
  unitOfWork: ApiRequestUnitOfWorkPort;
  artifacts?: ApiArtifactTransferPort;
}): Promise<{ status: number; body: unknown } | undefined> {
  const match = COMMAND_PATH.exec(input.path);
  const resource = RESOURCE_PATH.exec(input.path);
  if (input.method !== 'POST' || (!match && !resource)) return undefined;
  if (resource && (input.identity.scope !== 'tenant' || !input.identity.tenantId))
    throw new HttpCommandError('permission_denied', 'module client identity');
  if (
    match &&
    (input.identity.scope !== 'worker' ||
      !input.identity.attemptToken ||
      (input.identity.attemptId && input.identity.attemptId !== match[1]))
  ) {
    throw new HttpCommandError('permission_denied', 'module worker identity');
  }
  if (!/^[\x21-\x7e]{1,256}$/.test(input.idempotencyKey)) invalid();
  const request: Record<string, unknown> = match
    ? {
        ...envelope(input.body),
        attemptId: match[1],
        moduleKey: match[2],
        exportKey: match[3],
        kind: 'command',
        attemptToken: input.identity.attemptToken,
      }
    : {
        resourceKey: resource![1],
        operation: resource![3] ? 'action' : 'create',
        ...(resource![2] ? { objectId: resource![2], actionKey: resource![3] } : {}),
        input: JSON.parse(JSON.stringify(record(input.body))),
      };
  if (Buffer.byteLength(JSON.stringify(request), 'utf8') > 262144) invalid();
  const metadata = await input.unitOfWork.run(input.identity, (scope) =>
    scope.queries.execute({
      name: match ? 'module.material' : 'module.resource_material',
      input: { ...request, idempotencyKey: input.idempotencyKey },
    }),
  );
  const materials: object[] = [];
  let evidenceLoadFailed = false;
  try {
    for (const reference of commitments(metadata)) {
      if (!input.artifacts) invalid();
      materials.push(await load(reference, input.artifacts));
    }
  } catch {
    materials.length = 0;
    evidenceLoadFailed = true;
  }
  const result = await input.unitOfWork.run(input.identity, (scope) =>
    scope.commands.execute({
      name: match ? 'module.command' : 'module.resource',
      input: {
        ...request,
        materials,
        ...(evidenceLoadFailed ? { evidenceLoadFailed: true } : {}),
        idempotencyKey: input.idempotencyKey,
      },
    }),
  );
  // Policy denial receipts and audit events must commit before the HTTP denial is sent.
  const denied =
    result &&
    typeof result === 'object' &&
    !Array.isArray(result) &&
    (result as Record<string, unknown>)['error'] === 'policy_denied';
  return { status: denied ? 403 : resource && !resource[3] ? 201 : 200, body: result };
}
