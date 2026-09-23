import type { Pool } from 'pg';
import type { ProviderDispatchCredentialPort } from '@agentdb/application';
import { CommandError, queryOne } from './sql.js';
export function createProviderDispatchCredentialVerifier(
  pool: Pool,
): ProviderDispatchCredentialPort {
  return {
    capability: 'provider-dispatch-credential',
    async verify(input) {
      const token = input.authorizationHeader?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
      if (!token) throw new CommandError('authentication_required');
      const row = await queryOne<{ result: Record<string, unknown> }>(
        pool,
        'SELECT core.cmd_get_provider_dispatch($1::uuid,$2) AS result',
        [input.attemptId, token],
      );
      if (!row) throw new CommandError('authentication_required');
      const scope = row.result['requestScope'] === 'worker' ? 'worker' : 'tenant';
      return {
        scope,
        principalId: String(row.result['principalId']),
        ...(scope === 'tenant' ? { tenantId: String(row.result['tenantId']) } : {}),
        requestId: input.requestId,
        correlationId: input.correlationId,
      };
    },
  };
}
