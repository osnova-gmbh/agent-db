import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { AttemptCredentialPort, VerifiedAttemptCredentialContext } from '@agentdb/application';
import { CommandError, postgresRequestFailure, queryOne, type SqlClient } from './sql.js';
import {
  guardCheckedOutClient,
  hasUnknownQueryOutcome,
  rollbackForReuse,
} from './connection-recovery.js';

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
  readonly tenantId?: string;
}

/**
 * The one live attempt a token names for this worker principal (token-keyed routes). The
 * worker-step transaction verifies it again with core.verify_worker_attempt, under the tenant
 * returned here.
 */
const TOKEN_ATTEMPT_SQL = `SELECT wa.attempt_id AS "attemptId", wa.generation, wa.tenant_id AS "tenantId"
   FROM core.work_attempts wa
   LEFT JOIN core.pool_workers pw
     ON pw.tenant_id = wa.tenant_id
    AND pw.worker_id = wa.worker_id
  WHERE wa.attempt_token_sha256 = $1::bytea
    AND wa.lifecycle = 'active'
    AND wa.lease_expires_at > now()
    AND (
      wa.worker_id IS NULL
      OR (
        pw.principal_id = $2::uuid
        AND pw.revoked_at IS NULL
        AND pw.status <> 'revoked'
      )
    )
  LIMIT 2`;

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
  // The queue role reads no core table: verification goes through a definer entry point that
  // matches the token digest, lease and worker principal, and optionally binds the tenant.
  const text = `SELECT v.tenant_id AS "tenantId",
       v.attempt_id AS "attemptId",
       v.work_item_id AS "workItemId",
       v.run_id AS "runId",
       v.generation,
       v.lease_expires_at AS "leaseExpiresAt"
  FROM core.verify_worker_attempt($1::uuid, $2::bytea, $3::uuid, $4::boolean) v`;
  return {
    text,
    values: [
      input.attemptId,
      hashAttemptToken(trimmedToken),
      input.workerPrincipalId ?? null,
      input.bindTenantContext === true,
    ],
  };
}

/**
 * Validates the single-query verification row against generation and liveness
 * invariants, failing closed on missing, revoked, expired, or stale attempts.
 */
export function assertVerifiedAttemptRow(
  row: VerifiedAttemptRow | undefined,
  expectedGeneration?: number,
  missingCode: 'stale_attempt' | 'authentication_required' = 'stale_attempt',
): VerifiedAttemptRow {
  if (!row) {
    requireAttemptCredential(missingCode, 'invalid or expired attempt credential');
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
      if (!input.attemptId && !input.executionId && !input.resolveByToken) {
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
      if ((!executionId && !input.resolveByToken) || !pool) {
        requireAttemptCredential('authentication_required', 'attempt route required');
      }
      if (executionId && !UUID_PATTERN.test(executionId)) {
        requireAttemptCredential('validation_failed', 'executionId');
      }
      if (executionId === undefined && !UUID_PATTERN.test(input.workerPrincipalId)) {
        requireAttemptCredential('authentication_required', 'invalid attempt credential');
      }
      const client = guardCheckedOutClient(await pool.connect());
      let discard = false;
      try {
        const results = await Promise.allSettled([
          client.query('BEGIN TRANSACTION READ ONLY'),
          client.query("SELECT set_config('agentdb.scope', 'platform', true)"),
          executionId === undefined
            ? client.query<ExecutionAttemptRow>(TOKEN_ATTEMPT_SQL, [
                hashAttemptToken(trimmedToken),
                input.workerPrincipalId,
              ])
            : client.query<ExecutionAttemptRow>(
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
        const rows =
          queryResult && queryResult.status === 'fulfilled'
            ? (queryResult.value as { rows: ExecutionAttemptRow[] }).rows
            : [];
        const row = rows.length === 1 ? rows[0] : undefined;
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
          ...(executionId === undefined && row.tenantId ? { tenantId: row.tenantId } : {}),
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
