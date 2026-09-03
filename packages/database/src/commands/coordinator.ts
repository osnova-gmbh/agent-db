import type { CoordinatorCommandPort } from '@agentdb/application';
import { claimQueueOutbox, finishQueueOutbox } from './worker.js';
import type { SqlClient } from '../sql.js';

export function createCoordinatorCommandPort(client: SqlClient): CoordinatorCommandPort {
  return {
    capability: 'coordinator-command',
    async execute(command) {
      if (command.name === 'coordinator.outbox.claim') {
        const input = command.input as { limit?: number };
        return claimQueueOutbox(client, input.limit ?? 20);
      }
      if (command.name === 'coordinator.outbox.finish') {
        const input = command.input as { outboxId?: string };
        if (!input.outboxId) throw new Error('validation_failed');
        return finishQueueOutbox(client, input.outboxId);
      }
      throw new Error('route_not_found');
    },
  };
}
