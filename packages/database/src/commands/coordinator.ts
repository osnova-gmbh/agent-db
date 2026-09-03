import type { CoordinatorCommandPort } from '@agentdb/application';
import { claimOrphanArtifacts } from './artifacts.js';
import {
  claimActionDispatch,
  claimActionReconcile,
  recordActionReconciliation,
  recordActionResult,
} from './action-dispatch.js';
import { claimQueueOutbox, finishQueueOutbox } from './worker.js';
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
        return finishQueueOutbox(client, outboxId);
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
      throw new Error('route_not_found');
    },
  };
}
