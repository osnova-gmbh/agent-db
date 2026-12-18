import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { AttemptCredentialPort, VerifiedAttemptCredentialContext } from '@agentdb/application';
import { CommandError, postgresRequestFailure, queryOne, type SqlClient } from './sql.js';
import { hasUnknownQueryOutcome, rollbackForReuse } from './connection-recovery.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface VerifiedAttemptRow extends Record<string, unknown> {
  readonly tenantId: string;
  readonly attemptId: string;
  readonly workItemId: string;
  readonly runId: string;
  readonly generation: number;
  readonly leaseExpiresAt: string | Date;
}

export interface VerifyAttemptTokenInput {
  readonly attemptId: string;
  readonly attemptToken: string;
  readonly workerPrincipalId?: string;
  readonly expectedGeneration?: number;
  readonly bindTenantContext?: boolean;
}

interface ExecutionAttemptRow extends Record<string, unknown> {
  readonly attemptId: string;
  readonly generation: number;
}

function requireAttemptCredential(code: string, detail?: string): never {
  throw new CommandError(code, detail);
}

/** Deterministic SHA-256 digest matching core.work_attempts.attempt_token_sha256. */
export function hashAttemptToken(token: string): Buffer {
  return createHash('sha256').update(token.trim(), 'utf8').digest();
}

/** Builds the single-statement in-transaction attempt-token verification query. */
export function buildVerifyAttemptTokenQuery(input: VerifyAttemptTokenInput): {
  readonly text: string;
  readonly values: unknown[];
} {
  const trimmedToken = input.attemptToken.trim();
  if (!trimmedToken) {
    requireAttemptCredential('authentication_required', 'missing attempt token');
  }
  if (!UUID_PATTERN.test(input.attemptId)) {
    requireAttemptCredential('validation_failed', 'attemptId');
  }
  if (input.workerPrincipalId !== undefined && !UUID_PATTERN.test(input.workerPrincipalId)) {
    requireAttemptCredential('validation_failed', 'workerPrincipalId');
  }
  const bindContextSelect = input.bindTenantContext
    ? `, set_config('agentdb.scope', 'worker', true) AS "_boundScope", set_config('agentdb.tenant_id', wa.tenant_id::text, true) AS "_boundTenant"`
    : '';
  const text = `SELECT wa.tenant_id AS "tenantId",
       wa.attempt_id AS "attemptId",
       wa.work_item_id AS "workItemId",
       wa.run_id AS "runId",
       wa.generation,
       wa.lease_expires_at AS "leaseExpiresAt"${bindContextSelect}
  FROM core.work_attempts wa
  LEFT JOIN core.pool_workers pw
    ON pw.tenant_id = wa.tenant_id
   AND pw.worker_id = wa.worker_id
 WHERE wa.attempt_id = $1::uuid
   AND wa.attempt_token_sha256 = $2::bytea
   AND wa.lifecycle = 'active'
   AND wa.lease_expires_at > clock_timestamp()
   AND (
     wa.worker_id IS NULL
     OR (
       $3::uuid IS NOT NULL
       AND pw.principal_id = $3::uuid
       AND pw.revoked_at IS NULL
       AND pw.status <> 'revoked'
     )
   )`;
  return {
    text,
    values: [input.attemptId, hashAttemptToken(trimmedToken), input.workerPrincipalId ?? null],
  };
}

/**
 * Validates the single-query verification row against generation and liveness
 * invariants, failing closed on missing, revoked, expired, or stale attempts.
 */
export function assertVerifiedAttemptRow(
  row: VerifiedAttemptRow | undefined,
  expectedGeneration?: number,
): VerifiedAttemptRow {
  if (!row) {
    requireAttemptCredential('stale_attempt', 'invalid or expired attempt credential');
  }
  if (expectedGeneration !== undefined && row.generation !== expectedGeneration) {
    requireAttemptCredential('stale_attempt', 'generation');
  }
  return row;
}

/**
 * Verifies a worker attempt token once inside the active transaction without
 * checking out a separate pool connection or probing to_regprocedure.
 */
export async function verifyAttemptTokenInTransaction(
  client: SqlClient,
  input: VerifyAttemptTokenInput,
): Promise<VerifiedAttemptRow> {
  const { text, values } = buildVerifyAttemptTokenQuery(input);
  const row = await queryOne<VerifiedAttemptRow>(client, text, values);
  return assertVerifiedAttemptRow(row, input.expectedGeneration);
}

/**
 * HTTP-edge attempt credential adapter.
 *
 * Attempt-keyed routes skip the separate pool checkout entirely: syntax and
 * route invariants are checked here while cryptographic SHA-256 token
 * verification runs once inside the worker step transaction. Execution-keyed
 * routes resolve the owning attemptId via one read-only lookup when needed.
 */
export function createAttemptCredentialVerifier(pool?: Pool): AttemptCredentialPort {
  return {
    capability: 'attempt-credential',
    async verify(input): Promise<VerifiedAttemptCredentialContext> {
      const trimmedToken = input.attemptTokenHeader?.trim();
      if (!trimmedToken) {
        requireAttemptCredential('authentication_required', 'missing attempt token');
      }
      if (!input.attemptId && !input.executionId) {
        requireAttemptCredential('authentication_required', 'attempt route required');
      }
      if (input.attemptId) {
        if (!UUID_PATTERN.test(input.attemptId)) {
          requireAttemptCredential('validation_failed', 'attemptId');
        }
        return {
          attemptId: input.attemptId,
          generation: 0,
          workerPrincipalId: input.workerPrincipalId,
          requestId: input.requestId,
          correlationId: input.correlationId,
        };
      }
      const executionId = input.executionId;
      if (!executionId || !pool) {
        requireAttemptCredential('authentication_required', 'attempt route required');
      }
      if (!UUID_PATTERN.test(executionId)) {
        requireAttemptCredential('validation_failed', 'executionId');
      }
      const client = await pool.connect();
      let discard = false;
      try {
        const results = await Promise.allSettled([
          client.query('BEGIN TRANSACTION READ ONLY'),
          client.query("SELECT set_config('agentdb.scope', 'platform', true)"),
          client.query<ExecutionAttemptRow>(
            `SELECT wa.attempt_id AS "attemptId", wa.generation
               FROM core.executions e
               JOIN core.work_attempts wa
                 ON wa.tenant_id = e.tenant_id
                AND wa.attempt_id = e.attempt_id
               LEFT JOIN core.pool_workers pw
                 ON pw.tenant_id = wa.tenant_id
                AND pw.worker_id = wa.worker_id
              WHERE e.execution_id = $1::uuid
                AND wa.attempt_token_sha256 = $2::bytea
                AND wa.lifecycle = 'active'
                AND wa.lease_expires_at > clock_timestamp()
                AND (
                  wa.worker_id IS NULL
                  OR (
                    pw.principal_id = $3::uuid
                    AND pw.revoked_at IS NULL
                    AND pw.status <> 'revoked'
                  )
                )`,
            [executionId, hashAttemptToken(trimmedToken), input.workerPrincipalId],
          ),
        ]);
        for (const res of results) {
          if (res.status === 'rejected') {
            throw res.reason;
          }
        }
        const queryResult = results[2];
        const row =
          queryResult && queryResult.status === 'fulfilled'
            ? (queryResult.value as { rows: ExecutionAttemptRow[] }).rows[0]
            : undefined;
        await client.query('COMMIT');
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
        discard = !(await rollbackForReuse(client, error));
        if (hasUnknownQueryOutcome(error)) discard = true;
        throw postgresRequestFailure(error) ?? error;
      } finally {
        client.release(discard);
      }
    },
  };
}
