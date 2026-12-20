import { grantPolicyCapability } from './protected-actions.js';
import type { SqlClient } from '../sql.js';
import { queryOne } from '../sql.js';

export async function dispatchCapabilityGrantCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  hash: Buffer,
): Promise<unknown> {
  const create = name === 'admin.capability-grants.create';
  if (!create && name !== 'admin.capability-grants.revoke') return undefined;
  if (create && ['action.execute', 'universal.policy.target'].includes(String(input['capability'])))
    return grantPolicyCapability(client, input, hash);
  const row = await queryOne<{ result: unknown }>(
    client,
    create
      ? 'SELECT core.cmd_grant_capability($1::uuid,$2::uuid,$3::uuid,$4,$5::jsonb,$6,$7) AS result'
      : 'SELECT core.cmd_revoke_capability($1::uuid,$2::uuid,$3::bigint,$4,$5) AS result',
    create
      ? [
          input['tenantId'],
          input['principalId'] ?? null,
          input['installationId'] ?? null,
          input['capability'],
          JSON.stringify(input['scope']),
          input['idempotencyKey'],
          hash,
        ]
      : [
          input['tenantId'],
          input['grantId'],
          input['expectedVersion'],
          input['idempotencyKey'],
          hash,
        ],
  );
  return row?.result;
}

export async function listCapabilityGrants(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<unknown> {
  const row = await queryOne<{ result: unknown }>(
    client,
    'SELECT core.list_capability_grants($1::uuid,$2::integer,$3::uuid) AS result',
    [input['tenantId'], input['limit'] ?? 50, input['after'] ?? null],
  );
  return row?.result;
}
