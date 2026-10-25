import { queryOne, type SqlClient } from '../sql.js';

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
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ result: Record<string, unknown> }>(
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
  return row?.result ?? {};
}
