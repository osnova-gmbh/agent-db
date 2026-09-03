import type { CoordinatorCommandPort } from '@agentdb/application';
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
import { claimQueueOutbox, finishQueueOutbox } from './worker.js';
import { listPendingDispatches, observeDispatchJobs, replaceDispatch } from './recovery.js';
import type { SqlClient } from '../sql.js';

export function createCoordinatorCommandPort(client: SqlClient): CoordinatorCommandPort {
  return {
    capability: 'coordinator-command',
    async execute(command) {
      const input = command.input as Record<string, unknown>;
      if (command.name === 'coordinator.outbox.claim') {
        return claimQueueOutbox(client, Number(input['limit'] ?? 20));
      }
      if (command.name === 'coordinator.outbox.finish') {
        const outboxId = input['outboxId'];
        if (typeof outboxId !== 'string') throw new Error('validation_failed');
        const generation =
          typeof input['generation'] === 'number' ? input['generation'] : undefined;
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
