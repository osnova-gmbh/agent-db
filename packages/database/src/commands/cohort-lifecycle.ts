import type { CohortTransitionResource } from '@agentdb/application';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTransitionResource(value: unknown): value is CohortTransitionResource {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'installationId' in value &&
    typeof value.installationId === 'string' &&
    UUID.test(value.installationId) &&
    'deploymentId' in value &&
    typeof value.deploymentId === 'string' &&
    UUID.test(value.deploymentId) &&
    'status' in value &&
    (value.status === 'retained' || value.status === 'disabled')
  );
}

export async function transitionAgentCohort(
  client: SqlClient,
  input: {
    tenantId: string;
    installationId: string;
    deploymentId: string;
    transition: 'retain' | 'retire';
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<CohortTransitionResource> {
  const row = await queryOne<{ result: unknown }>(
    client,
    `SELECT core.cmd_transition_agent_cohort($1::uuid,$2::uuid,$3::uuid,$4,$5,$6) AS result`,
    [
      input.tenantId,
      input.installationId,
      input.deploymentId,
      input.transition,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  const result = row?.result;
  if (!isTransitionResource(result)) {
    throw new CommandError('validation_failed', 'cohort transition result');
  }
  return result;
}
