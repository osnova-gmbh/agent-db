import {
  parseAllocateArtifactUploadRequest,
  parseCreateContextItemRequest,
  parseCreateContextManifestRequest,
  parseExpectedVersionRequest,
  parsePrepareActionRequest,
  parseProviderCallbackRequest,
  parseWorkerPrepareActionRequest,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const UUID = '[0-9a-f-]{36}';

type CommandFn = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;
type QueryFn = (
  name: string,
  input: Record<string, unknown>,
) => Promise<{ status: number; body: unknown }>;

export async function dispatchM4Http(
  method: string,
  path: string,
  idempotencyKey: string | undefined,
  body: unknown,
  command: CommandFn,
  query: QueryFn,
): Promise<{ status: number; body: unknown } | undefined> {
  if (method === 'POST' && path === '/v1/artifact-uploads') {
    return command('artifacts.allocate', parseAllocateArtifactUploadRequest(body), 201);
  }
  const artifact = new RegExp(`^/v1/artifacts/(${UUID})$`).exec(path);
  if (method === 'GET' && artifact) return query('artifacts.get', { artifactId: artifact[1] });
  const content = new RegExp(`^/v1/artifacts/(${UUID})/(?:content|bytes)$`).exec(path);
  if (method === 'GET' && content) return query('artifacts.get', { artifactId: content[1] });
  if (method === 'POST' && path === '/v1/context-items') {
    return command('context.items.create', parseCreateContextItemRequest(body), 201);
  }
  if (method === 'POST' && path === '/v1/context-manifests') {
    return command('context.manifests.create', parseCreateContextManifestRequest(body), 201);
  }
  const compile = new RegExp(`^/v1/context-manifests/(${UUID})/compile$`).exec(path);
  if (method === 'POST' && compile) {
    return command('context.manifests.compile', { manifestId: compile[1] }, 200);
  }
  if (method === 'POST' && path === '/v1/actions') {
    const parsed = parsePrepareActionRequest(body);
    return command(
      'actions.prepare',
      {
        provider: parsed.provider,
        credentialAccount: parsed.credentialAccount,
        operation: parsed.operation,
        actionKey: parsed.idempotencyKey,
        inputSha256: parsed.inputSha256,
        inputArtifactId: parsed.inputArtifactId,
        inputAttachments: parsed.inputAttachments,
        caseId: parsed.caseId,
      },
      201,
    );
  }
  const actionGet = new RegExp(`^/v1/actions/(${UUID})$`).exec(path);
  if (method === 'GET' && actionGet) return query('actions.get', { actionId: actionGet[1] });
  const actionOp = new RegExp(
    `^/v1/actions/(${UUID})/(approve|reject|cancel|request-reconciliation|compensate)$`,
  ).exec(path);
  if (method === 'POST' && actionOp) {
    const expected = parseExpectedVersionRequest(body);
    const verb = actionOp[2];
    if (verb === 'compensate') {
      const record = body as Record<string, unknown>;
      const inputSha256 = typeof record['inputSha256'] === 'string' ? record['inputSha256'] : '';
      if (!inputSha256) throw new HttpCommandError('validation_failed', 'inputSha256');
      return command(
        'actions.compensate',
        { actionId: actionOp[1], expectedVersion: expected.expectedVersion, inputSha256 },
        201,
      );
    }
    const name =
      verb === 'request-reconciliation'
        ? 'actions.request_reconciliation'
        : `actions.${verb ?? 'approve'}`;
    return command(name, { actionId: actionOp[1], expectedVersion: expected.expectedVersion }, 200);
  }
  const callback = new RegExp('^/v1/provider-callbacks/([a-z][a-z0-9_-]{0,63})$').exec(path);
  if (method === 'POST' && callback) {
    const parsed = parseProviderCallbackRequest(body);
    return command(
      'actions.callback',
      {
        provider: callback[1],
        credentialAccount: parsed.credentialAccount,
        operation: parsed.operation,
        actionKey: parsed.idempotencyKey,
        deliveryId: parsed.deliveryId,
        result: parsed.result,
        idempotencyKey: parsed.deliveryId,
      },
      200,
    );
  }
  const workerAction = new RegExp(`^/v1/worker/executions/(${UUID})/actions$`).exec(path);
  if (method === 'POST' && workerAction) {
    const parsed = parseWorkerPrepareActionRequest(body);
    return command(
      'actions.prepare',
      {
        provider: parsed.provider,
        credentialAccount: parsed.credentialAccount,
        operation: parsed.operation,
        actionKey: parsed.idempotencyKey,
        inputSha256: parsed.inputSha256,
        inputArtifactId: parsed.inputArtifactId,
        inputAttachments: parsed.inputAttachments,
        caseId: parsed.caseId,
        executionId: workerAction[1],
        generation: parsed.generation,
        ...(parsed.governanceSnapshotId === undefined
          ? {}
          : {
              governanceSnapshotId: parsed.governanceSnapshotId,
              governanceFacts: parsed.governanceFacts,
              evidenceArtifactId: parsed.evidenceArtifactId,
              evidenceSha256: parsed.evidenceSha256,
            }),
      },
      201,
    );
  }
  if (method === 'POST' && path === '/v1/admin/recovery/unfreeze') {
    if (process.env['AGENTDB_RECOVERY_MODE'] !== 'freeze') {
      throw new HttpCommandError('not_found', 'unfreeze');
    }
    if (!idempotencyKey)
      throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
    return command('admin.recovery.unfreeze', {}, 200);
  }
  return undefined;
}
