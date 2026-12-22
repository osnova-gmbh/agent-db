import type { CoordinatorCommandPort } from '@agentdb/application';
import { claimOrphanArtifacts } from './artifacts.js';
import { queryOne, type SqlClient } from '../sql.js';

/**
 * Coordinator commands that remain outside the maintenance sweep: provider operation
 * configuration and orphaned artifact retention. Timers, expired leases and queue and
 * outbox retention run as the sweep's `core.sweep_*` steps.
 */
export function createCoordinatorCommandPort(client: SqlClient): CoordinatorCommandPort {
  return {
    capability: 'coordinator-command',
    async execute(command) {
      const input = command.input as Record<string, unknown>;
      if (command.name === 'coordinator.providers.operation')
        return queryOne(client, 'SELECT core.cmd_configure_provider_operation($1,$2,$3,$4,$5,$6)', [
          input['provider'],
          input['operation'],
          input['idempotent'],
          input['hasStatusLookup'],
          input['requiresApproval'],
          input['riskClass'],
        ]);
      if (command.name === 'coordinator.artifacts.claim_orphans') {
        return claimOrphanArtifacts(client, Number(input['limit'] ?? 20));
      }
      throw new Error('route_not_found');
    },
  };
}
