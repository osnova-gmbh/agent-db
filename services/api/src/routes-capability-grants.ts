import type { ApiRequestScope } from '@agentdb/application';
import { parseGrantCapabilityRequest, parseRevokeCapabilityRequest } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

export async function dispatchCapabilityGrantsHttp(
  method: string,
  path: string,
  body: unknown,
  scope: ApiRequestScope,
  idempotencyKey: string | undefined,
  listQuery?: { limit?: number; after?: string },
): Promise<{ status: number; body: unknown } | undefined> {
  const match =
    /^\/v1\/admin\/tenants\/([0-9a-f-]{36})\/capability-grants(?:\/([0-9a-f-]{36})\/revoke)?$/.exec(
      path,
    );
  if (!match) return undefined;
  const tenantId = match[1];
  if (method === 'GET' && !match[2]) {
    if (
      (listQuery?.limit !== undefined && listQuery.limit > 100) ||
      (listQuery?.after !== undefined &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(listQuery.after))
    )
      throw new HttpCommandError('validation_failed', 'grant page');
    return {
      status: 200,
      body: await scope.queries.execute({
        name: 'admin.capability-grants.list',
        input: { tenantId, ...listQuery },
      }),
    };
  }
  if (method !== 'POST') return undefined;
  if (!idempotencyKey) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
  const input = match[2]
    ? { tenantId, grantId: match[2], ...parseRevokeCapabilityRequest(body), idempotencyKey }
    : { tenantId, ...parseGrantCapabilityRequest(body), idempotencyKey };
  return {
    status: match[2] ? 200 : 201,
    body: await scope.commands.execute({
      name: `admin.capability-grants.${match[2] ? 'revoke' : 'create'}`,
      input,
    }),
  };
}
