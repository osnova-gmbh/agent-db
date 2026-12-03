import type { Pool } from 'pg';
import type { AttemptCredentialPort, VerifiedAttemptCredentialContext } from '@agentdb/application';
import { CommandError, queryOne } from './sql.js';
import { hasUnknownQueryOutcome } from './connection-recovery.js';

interface AttemptCredentialRow extends Record<string, unknown> {
  readonly attemptId: string;
  readonly generation: number;
}

function requireAttemptCredential(code: string, detail?: string): never {
  throw new CommandError(code, detail);
}

/** Database-backed attempt token verification for the HTTP edge. */
export function createAttemptCredentialVerifier(pool: Pool): AttemptCredentialPort {
  return {
    capability: 'attempt-credential',
    async verify(input): Promise<VerifiedAttemptCredentialContext> {
      if (!input.attemptTokenHeader?.trim()) {
        requireAttemptCredential('authentication_required', 'missing attempt token');
      }
      if (!input.attemptId && !input.executionId) {
        requireAttemptCredential('authentication_required', 'attempt route required');
      }
      const client = await pool.connect();
      let discard = false;
      try {
        const row = await queryOne<AttemptCredentialRow>(
          client,
          `SELECT attempt_id AS "attemptId", generation
             FROM core.verify_attempt_credential($1::uuid, $2, $3::uuid, $4::uuid)`,
          [
            input.workerPrincipalId,
            input.attemptTokenHeader.trim(),
            input.attemptId ?? null,
            input.executionId ?? null,
          ],
        );
        if (!row) {
          requireAttemptCredential('authentication_required', 'invalid attempt credential');
        }
        return {
          attemptId: row.attemptId,
          generation: row.generation,
          workerPrincipalId: input.workerPrincipalId,
          requestId: input.requestId,
          correlationId: input.correlationId,
        };
      } catch (error) {
        discard = hasUnknownQueryOutcome(error);
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}
