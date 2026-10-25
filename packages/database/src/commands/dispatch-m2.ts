import { executionArtifactCommand } from './worker-artifacts.js';
import { transitionAgentCohort } from './cohort-lifecycle.js';
import {
  createDefinition,
  createDeployment,
  createInstallation,
  createPool,
  createPoolWorker,
  createPublisher,
  createVersion,
} from './publication.js';
import { acceptQuery, cancelRun, grantRunAccess, revokeRunGrant } from './query-run.js';
import {
  claimWork,
  completeAttempt,
  failAttempt,
  finishExecution,
  heartbeatAttempt,
  parkAttempt,
  recordEvidence,
  startExecution,
} from './worker.js';
import { assertRecoveryActive } from './recovery.js';
import type { SqlClient } from '../sql.js';

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  return value;
}

function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

export function dispatchM2Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  switch (name) {
    case 'admin.cohorts.retain':
    case 'admin.cohorts.retire':
      return transitionAgentCohort(client, {
        tenantId: text(input, 'tenantId'),
        installationId: text(input, 'installationId'),
        deploymentId: text(input, 'deploymentId'),
        transition: name === 'admin.cohorts.retain' ? 'retain' : 'retire',
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.publishers.create':
      return createPublisher(client, {
        slug: text(input, 'slug'),
        displayName: text(input, 'displayName'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.definitions.create':
      return createDefinition(client, {
        publisherId: text(input, 'publisherId'),
        stableKey: text(input, 'stableKey'),
        displayName: text(input, 'displayName'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.versions.create':
      return createVersion(client, {
        definitionId: text(input, 'definitionId'),
        versionLabel: text(input, 'versionLabel'),
        executableSha256: text(input, 'executableSha256'),
        manifestSha256: text(input, 'manifestSha256'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.installations.create':
      return createInstallation(client, {
        tenantId: text(input, 'tenantId'),
        definitionId: text(input, 'definitionId'),
        versionId: text(input, 'versionId'),
        agentPrincipalId: text(input, 'agentPrincipalId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.pools.create':
      return createPool(client, {
        definitionId: text(input, 'definitionId'),
        versionId: text(input, 'versionId'),
        name: text(input, 'name'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.pool_workers.create':
      return createPoolWorker(client, {
        poolId: text(input, 'poolId'),
        principalId: text(input, 'principalId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'admin.deployments.create':
      return createDeployment(client, {
        tenantId: text(input, 'tenantId'),
        installationId: text(input, 'installationId'),
        poolId: text(input, 'poolId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'queries.accept': {
      const query: {
        idempotencyKey: string;
        requestHash: Buffer;
        installationId?: string;
        inputSha256?: string;
        inputText?: string;
        inputAttachments?: unknown[];
        modelSpend?: { currency: string; maxCost: string };
        caseId?: string;
        taskId?: string;
      } = { idempotencyKey, requestHash: hash };
      query.inputAttachments = Array.isArray(input['inputAttachments'])
        ? input['inputAttachments']
        : [];
      if (input['modelSpend'] !== undefined) {
        query.modelSpend = input['modelSpend'] as { currency: string; maxCost: string };
      }
      const installationId = optionalText(input, 'installationId');
      const inputSha256 = optionalText(input, 'inputSha256');
      const inputText = optionalText(input, 'inputText');
      if (installationId) query.installationId = installationId;
      if (inputSha256) query.inputSha256 = inputSha256;
      if (inputText) query.inputText = inputText;
      const caseId = optionalText(input, 'caseId');
      const taskId = optionalText(input, 'taskId');
      if (caseId) query.caseId = caseId;
      if (taskId) query.taskId = taskId;
      return assertRecoveryActive(client).then(() => acceptQuery(client, query));
    }
    case 'runs.cancel':
      return cancelRun(client, {
        runId: text(input, 'runId'),
        expectedVersion: Number(input['expectedVersion']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'runs.grants.create':
      return grantRunAccess(client, {
        runId: text(input, 'runId'),
        principalId: text(input, 'principalId'),
        permissions: input['permissions'] as string[],
        idempotencyKey,
        requestHash: hash,
      });
    case 'runs.grants.revoke':
      return revokeRunGrant(client, {
        runId: text(input, 'runId'),
        grantId: text(input, 'grantId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'worker.claims': {
      const claim: { idempotencyKey: string; requestHash: Buffer; dispatchId?: string } = {
        idempotencyKey,
        requestHash: hash,
      };
      const dispatchId = optionalText(input, 'dispatchId');
      if (dispatchId) claim.dispatchId = dispatchId;
      return assertRecoveryActive(client).then(() => claimWork(client, claim));
    }
    case 'worker.heartbeat':
      return heartbeatAttempt(client, {
        attemptId: text(input, 'attemptId'),
        generation: Number(input['generation']),
      });
    case 'worker.park':
      return parkAttempt(client, {
        attemptId: text(input, 'attemptId'),
        generation: Number(input['generation']),
        checkpointId: text(input, 'checkpointId'),
      });
    case 'worker.complete':
      return completeAttempt(client, {
        attemptId: text(input, 'attemptId'),
        generation: Number(input['generation']),
        resultSha256: text(input, 'resultSha256'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'worker.fail':
      return failAttempt(client, {
        attemptId: text(input, 'attemptId'),
        generation: Number(input['generation']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'worker.executions.start':
      return startExecution(client, {
        attemptId: text(input, 'attemptId'),
        generation: Number(input['generation']),
      });
    case 'worker.artifacts.allocate':
      return executionArtifactCommand(client, 'allocate', input);
    case 'worker.artifacts.finalize':
      return executionArtifactCommand(client, 'finalize', input);
    case 'worker.evidence':
      return recordEvidence(client, {
        executionId: text(input, 'executionId'),
        generation: Number(input['generation']),
        sha256: text(input, 'sha256'),
      });
    case 'worker.executions.finish':
      return finishExecution(client, {
        executionId: text(input, 'executionId'),
        generation: Number(input['generation']),
        lifecycle: text(input, 'lifecycle'),
      });
    default:
      return undefined;
  }
}
