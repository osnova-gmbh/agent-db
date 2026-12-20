import { prepareProtectedAction, readProtectedAction } from './protected-actions.js';
import { getClaimArtifact, getExecutionArtifactUpload } from './worker-artifacts.js';
import {
  allocateArtifactUpload,
  finalizeArtifactUpload,
  getArtifact,
  getArtifactUpload,
} from './artifacts.js';
import { compileContextManifest, createContextItem, createContextManifest } from './context.js';
import {
  compensateAction,
  prepareAction,
  providerCallback,
  recoveryUnfreeze,
  transitionAction,
} from './actions.js';
import { queryOne, type SqlClient } from '../sql.js';

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  return value;
}

function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

export function dispatchM4Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  switch (name) {
    case 'artifacts.allocate': {
      const allocated: {
        mediaType: string;
        classification: string;
        idempotencyKey: string;
        requestHash: Buffer;
        sha256?: string;
        byteLength?: number;
      } = {
        mediaType: text(input, 'mediaType'),
        classification: text(input, 'classification'),
        idempotencyKey,
        requestHash: hash,
      };
      const sha256 = optionalText(input, 'sha256');
      if (sha256) allocated.sha256 = sha256;
      if (typeof input['byteLength'] === 'number') allocated.byteLength = input['byteLength'];
      return allocateArtifactUpload(client, allocated);
    }
    case 'artifacts.finalize':
      return finalizeArtifactUpload(client, {
        uploadId: text(input, 'uploadId'),
        sha256: text(input, 'sha256'),
        byteLength: Number(input['byteLength']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'context.items.create': {
      const item: {
        authorityClass: string;
        provenance: string;
        classification: string;
        idempotencyKey: string;
        requestHash: Buffer;
        purpose?: string;
        slot?: string;
        content?: string;
        artifactId?: string;
        itemId?: string;
      } = {
        authorityClass: text(input, 'authorityClass'),
        provenance: text(input, 'provenance'),
        classification: text(input, 'classification'),
        idempotencyKey,
        requestHash: hash,
      };
      const purpose = optionalText(input, 'purpose');
      const slot = optionalText(input, 'slot');
      const content = optionalText(input, 'content');
      const artifactId = optionalText(input, 'artifactId');
      const itemId = optionalText(input, 'itemId');
      if (purpose) item.purpose = purpose;
      if (slot) item.slot = slot;
      if (content) item.content = content;
      if (artifactId) item.artifactId = artifactId;
      if (itemId) item.itemId = itemId;
      return createContextItem(client, item);
    }
    case 'context.manifests.create': {
      const manifest: {
        maxClassification: string;
        idempotencyKey: string;
        requestHash: Buffer;
        caseId?: string;
        purpose?: string;
        budgetBytes?: number;
        budgetItems?: number;
        budgetTokens?: number;
        itemIds?: string[];
      } = {
        maxClassification: text(input, 'maxClassification'),
        idempotencyKey,
        requestHash: hash,
      };
      const caseId = optionalText(input, 'caseId');
      const purpose = optionalText(input, 'purpose');
      if (caseId) manifest.caseId = caseId;
      if (purpose) manifest.purpose = purpose;
      if (typeof input['budgetBytes'] === 'number') manifest.budgetBytes = input['budgetBytes'];
      if (typeof input['budgetItems'] === 'number') manifest.budgetItems = input['budgetItems'];
      if (typeof input['budgetTokens'] === 'number') manifest.budgetTokens = input['budgetTokens'];
      if (Array.isArray(input['itemIds'])) manifest.itemIds = input['itemIds'] as string[];
      return createContextManifest(client, manifest);
    }
    case 'context.manifests.compile':
      return compileContextManifest(client, {
        manifestId: text(input, 'manifestId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'actions.prepare': {
      if (input['governanceSnapshotId'] !== undefined) {
        return queryOne<{ result: unknown }>(
          client,
          'SELECT core.cmd_prepare_governed_action($1::jsonb,$2,$3) AS result',
          [JSON.stringify(input), idempotencyKey, hash],
        ).then((row) => row?.result);
      }
      if (input['executionId']) return prepareProtectedAction(client, input, idempotencyKey, hash);
      const action: {
        provider: string;
        credentialAccount: string;
        operation: string;
        actionKey: string;
        inputSha256: string;
        inputArtifactId?: string;
        inputAttachments?: unknown[];
        idempotencyKey: string;
        requestHash: Buffer;
        caseId?: string;
        executionId?: string;
        generation?: number;
      } = {
        provider: text(input, 'provider'),
        credentialAccount: text(input, 'credentialAccount'),
        operation: text(input, 'operation'),
        actionKey: text(input, 'actionKey'),
        inputSha256: text(input, 'inputSha256'),
        idempotencyKey,
        requestHash: hash,
      };
      const caseId = optionalText(input, 'caseId');
      const executionId = optionalText(input, 'executionId');
      const inputArtifactId = optionalText(input, 'inputArtifactId');
      if (inputArtifactId) action.inputArtifactId = inputArtifactId;
      if (Array.isArray(input['inputAttachments']))
        action.inputAttachments = input['inputAttachments'];
      if (caseId) action.caseId = caseId;
      if (executionId) action.executionId = executionId;
      if (typeof input['generation'] === 'number') action.generation = input['generation'];
      return prepareAction(client, action);
    }
    case 'actions.approve':
    case 'actions.reject':
    case 'actions.cancel':
    case 'actions.request_reconciliation':
      return transitionAction(client, {
        actionId: text(input, 'actionId'),
        expectedVersion: Number(input['expectedVersion']),
        lifecycle:
          name === 'actions.approve'
            ? 'approved'
            : name === 'actions.reject'
              ? 'rejected'
              : name === 'actions.cancel'
                ? 'cancelled'
                : 'reconciliation_required',
        idempotencyKey,
        requestHash: hash,
      });
    case 'actions.compensate':
      return compensateAction(client, {
        actionId: text(input, 'actionId'),
        expectedVersion: Number(input['expectedVersion']),
        inputSha256: text(input, 'inputSha256'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'actions.callback':
      return providerCallback(client, {
        provider: text(input, 'provider'),
        credentialAccount: text(input, 'credentialAccount'),
        operation: text(input, 'operation'),
        actionKey: text(input, 'actionKey'),
        deliveryId: text(input, 'deliveryId'),
        result: text(input, 'result'),
      });
    case 'admin.recovery.unfreeze':
      return recoveryUnfreeze(client, { idempotencyKey, requestHash: hash });
    default:
      return undefined;
  }
}

export async function dispatchM4Query(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown | undefined> {
  if (name === 'artifacts.get') return getArtifact(client, text(input, 'artifactId'));
  if (name === 'worker.artifacts.upload.get') return getExecutionArtifactUpload(client, input);
  if (name === 'worker.artifacts.get') return getClaimArtifact(client, input);
  if (name === 'artifacts.upload.get') return getArtifactUpload(client, text(input, 'uploadId'));
  if (name === 'actions.get') return readProtectedAction(client, text(input, 'actionId'));
  if (name === 'worker.actions.get') {
    const row = await queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_get_worker_action($1::uuid,$2::uuid,$3,$4,$5,$6,$7) AS result',
      [
        input['attemptId'],
        input['actionId'] ?? null,
        input['attemptToken'],
        input['provider'] ?? null,
        input['credentialAccount'] ?? null,
        input['operation'] ?? null,
        input['idempotencyKey'] ?? null,
      ],
    );
    return row?.result;
  }
  return undefined;
}
