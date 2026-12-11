import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort, CoordinatorCommandPort } from '@agentdb/application';
import { claimOrphanArtifacts } from './artifacts.js';
import {
  claimActionDispatch,
  claimActionReconcile,
  recordActionReconciliation,
  recordActionResult,
} from './action-dispatch.js';
import {
  claimDueTimers,
  expireStaleWorkAttempts,
  readRecoveryMode,
} from './coordinator-maintenance.js';
import { claimMaintenance, failMaintenance, finishMaintenance } from './maintenance-claim.js';
import { rebuildProjection, recordProjectionRebuildFailure } from './projection-rebuild.js';
import { claimQueueOutbox, finishQueueOutbox } from './worker.js';
import { dispatchTenantPurgeCommand, TENANT_PURGE_COMMANDS } from './tenant-purge.js';
import { listPendingDispatches, observeDispatchJobs, replaceDispatch } from './recovery.js';
import { queryOne, type SqlClient } from '../sql.js';
import { bindNewQueueDispatches } from '../queue-delivery/bind-new.js';
import { rollbackForReuse } from '../connection-recovery.js';

const DISPATCH_PRODUCERS = new Set([
  'coordinator.timers.release',
  'coordinator.attempts.expire',
  'coordinator.actions.record',
  'coordinator.actions.record_reconcile',
  'coordinator.dispatches.replace',
]);

function transactionalProducerPort(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
  instanceId: string,
): CoordinatorCommandPort {
  return {
    capability: 'coordinator-command',
    async execute(command) {
      if (!DISPATCH_PRODUCERS.has(command.name)) {
        return createCoordinatorCommandPort(pool, { instanceId }).execute(command);
      }
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query('BEGIN');
        await client.query('SELECT set_config($1,$2,true)', [
          'agentdb.queue_transaction_nonce',
          randomUUID(),
        ]);
        const result = await createCoordinatorCommandPort(client, { instanceId }).execute(command);
        await bindNewQueueDispatches(client, queue, 'agentdb_queue_coordinator');
        await client.query('COMMIT');
        return result;
      } catch (error) {
        discard = !(await rollbackForReuse(client, error));
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}

export function createCoordinatorCommandPort(
  client: SqlClient,
  options?: { readonly instanceId?: string; readonly queue?: ApiTransactionalQueuePort },
): CoordinatorCommandPort {
  const instanceId = options?.instanceId ?? 'coordinator';
  if (options?.queue) {
    if (typeof (client as Pool).connect !== 'function')
      throw new Error('coordinator pool required');
    return transactionalProducerPort(client as Pool, options.queue, instanceId);
  }
  return {
    capability: 'coordinator-command',
    async execute(command) {
      const input = command.input as Record<string, unknown>;
      if (command.name === 'coordinator.maintenance.claim') {
        const claimInput = {
          jobKind: String(input['jobKind']),
          resourceType: String(input['resourceType']),
          resourceId: String(input['resourceId']),
          claimedBy: String(input['claimedBy'] ?? instanceId),
          ...(typeof input['leaseSeconds'] === 'number'
            ? { leaseSeconds: input['leaseSeconds'] }
            : {}),
        };
        return claimMaintenance(client, claimInput);
      }
      if (command.name === 'coordinator.maintenance.finish') {
        return finishMaintenance(client, {
          claimId: String(input['claimId']),
          generation: Number(input['generation']),
          token: input['token'] as Buffer,
        });
      }
      if (command.name === 'coordinator.maintenance.fail') {
        return failMaintenance(
          client,
          {
            claimId: String(input['claimId']),
            generation: Number(input['generation']),
            token: input['token'] as Buffer,
          },
          typeof input['error'] === 'object' && input['error'] !== null
            ? (input['error'] as Record<string, unknown>)
            : {},
        );
      }
      if (command.name === 'coordinator.projection.rebuild') {
        return rebuildProjection(client, {
          projectionKey: String(input['projectionKey']),
          tenantId: String(input['tenantId']),
          scopeId: String(input['scopeId']),
          claim: {
            claimId: String(input['claimId']),
            generation: Number(input['generation']),
            token: input['token'] as Buffer,
          },
        });
      }
      if (command.name === 'coordinator.projection.rebuild_failure') {
        return recordProjectionRebuildFailure(client, {
          projectionKey: String(input['projectionKey']),
          tenantId: String(input['tenantId']),
          scopeId: String(input['scopeId']),
          claim: {
            claimId: String(input['claimId']),
            generation: Number(input['generation']),
            token: input['token'] as Buffer,
          },
          errorCode: String(input['errorCode']),
        });
      }
      if (command.name === 'coordinator.outbox.claim') {
        const outboxInput = {
          limit: Number(input['limit'] ?? 20),
          claimedBy: String(input['claimedBy'] ?? instanceId),
          ...(typeof input['leaseSeconds'] === 'number'
            ? { leaseSeconds: input['leaseSeconds'] }
            : {}),
        };
        return claimQueueOutbox(client, outboxInput);
      }
      if (command.name === 'coordinator.outbox.finish') {
        const outboxId = input['outboxId'];
        if (typeof outboxId !== 'string') throw new Error('validation_failed');
        const generation = Number(input['generation']);
        if (!Number.isFinite(generation)) throw new Error('validation_failed');
        return finishQueueOutbox(client, outboxId, generation);
      }
      if (command.name === 'coordinator.timers.release') {
        return claimDueTimers(client, Number(input['limit'] ?? 20));
      }
      if (command.name === 'coordinator.attempts.expire') {
        return expireStaleWorkAttempts(client, Number(input['limit'] ?? 20));
      }
      if (command.name === 'coordinator.recovery.mode') {
        return readRecoveryMode(client);
      }
      if (command.name === 'coordinator.providers.operation')
        return queryOne(client, 'SELECT core.cmd_configure_provider_operation($1,$2,$3,$4,$5,$6)', [
          input['provider'],
          input['operation'],
          input['idempotent'],
          input['hasStatusLookup'],
          input['requiresApproval'],
          input['riskClass'],
        ]);
      if (command.name === 'coordinator.providers.configure')
        return queryOne(client, 'SELECT core.cmd_configure_provider_resource($1::uuid,$2,$3,$4)', [
          input['tenantId'],
          input['provider'],
          input['credentialAccount'],
          input['resourceKey'],
        ]);
      if (command.name === 'coordinator.providers.executor_stopped')
        return queryOne(
          client,
          'SELECT core.cmd_confirm_provider_executor_stopped($1::uuid,$2::uuid,$3,$4)',
          [input['actionId'], input['attemptId'], input['generation'], input['reason']],
        );
      if (command.name === 'coordinator.actions.claim') {
        return claimActionDispatch(client, Number(input['limit'] ?? 10));
      }
      if (command.name === 'coordinator.actions.record') {
        const recorded: {
          actionId: string;
          attemptId: string;
          generation: number;
          lifecycle: string;
          outcome?: string;
        } = {
          actionId: String(input['actionId']),
          attemptId: String(input['attemptId']),
          generation: Number(input['generation']),
          lifecycle: String(input['lifecycle']),
        };
        if (typeof input['outcome'] === 'string') recorded.outcome = input['outcome'];
        return recordActionResult(client, recorded);
      }
      if (command.name === 'coordinator.actions.claim_reconcile') {
        return claimActionReconcile(client, Number(input['limit'] ?? 10));
      }
      if (command.name === 'coordinator.actions.record_reconcile') {
        return recordActionReconciliation(client, {
          actionId: String(input['actionId']),
          attemptId: String(input['attemptId']),
          generation: Number(input['generation']),
          outcome: String(input['outcome']),
        });
      }
      if (command.name === 'coordinator.artifacts.claim_orphans') {
        return claimOrphanArtifacts(client, Number(input['limit'] ?? 20));
      }
      if (command.name === 'coordinator.queue.project_failed') {
        const row = await queryOne<{ projected: unknown }>(
          client,
          'SELECT core.queue_project_failed_jobs($1::integer) AS projected',
          [Number(input['limit'] ?? 20)],
        );
        return row?.projected ?? [];
      }
      if (command.name === 'coordinator.actions.release_dead') {
        const row = await queryOne<{ released: unknown }>(
          client,
          'SELECT core.queue_release_dead_action_attempts($1::integer) AS released',
          [Number(input['limit'] ?? 20)],
        );
        return row?.released ?? [];
      }
      if (TENANT_PURGE_COMMANDS.has(command.name)) {
        return dispatchTenantPurgeCommand(client, command.name, input);
      }
      if (command.name === 'coordinator.dispatches.list') {
        return listPendingDispatches(client);
      }
      if (command.name === 'coordinator.dispatches.observe') {
        return observeDispatchJobs(
          client,
          String(input['dispatchId']),
          Number(input['liveJobCount'] ?? 0),
        );
      }
      if (command.name === 'coordinator.dispatches.replace') {
        return replaceDispatch(client, String(input['dispatchId']));
      }
      if (command.name === 'coordinator.dispatches.job_counts') {
        try {
          const result = await client.query<{ jobId: string; liveJobCount: number }>(
            `SELECT COALESCE(j.singletonkey, '') AS "jobId", count(*)::int AS "liveJobCount"
               FROM pgboss.job j
              WHERE j.name = 'agentdb.work'
                AND j.state IN ('created', 'active', 'retry')
              GROUP BY j.singletonkey`,
          );
          return result.rows;
        } catch {
          return [];
        }
      }
      throw new Error('route_not_found');
    },
  };
}
