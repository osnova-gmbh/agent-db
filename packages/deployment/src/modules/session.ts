import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type pg from 'pg';
import {
  acquireCoreMigrationLock,
  waitForAdvisoryLock,
  MigrationInputError,
  type LockSession,
} from '@agentdb/db-core';
import { ModuleContractError } from '@agentdb/module-kit';
export const DEFAULT_DEPLOYMENT_LOCK_TIMEOUT_MS = 5_000;
export type ModuleLockOptions = {
  timeoutMs?: number;
  /** Existing active platform administrator selected by the trusted deployment caller. */
  principalId?: string;
};

export class DeploymentBusyError extends Error {
  readonly retryable = true;
  constructor() {
    super('deployment_busy');
    this.name = 'DeploymentBusyError';
  }
}

function lockDeadline(options: ModuleLockOptions): number {
  const timeoutMs = options.timeoutMs ?? DEFAULT_DEPLOYMENT_LOCK_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000)
    throw new ModuleContractError('deployment lock timeout');
  return performance.now() + timeoutMs;
}

function deploymentLockError(error: unknown): never {
  if (error instanceof MigrationInputError && error.code === 'LOCK')
    throw new DeploymentBusyError();
  throw error;
}

export async function moduleSession<T>(
  config: pg.ClientConfig,
  work: (client: pg.Client, deadlineAt: number, restoreStatementTimeoutMs: number) => Promise<T>,
  options: ModuleLockOptions = {},
): Promise<T> {
  const deadlineAt = lockDeadline(options);
  let lock: LockSession | undefined;
  let failed = false;
  try {
    try {
      lock = await acquireCoreMigrationLock(config, { deadlineAt });
    } catch (error) {
      deploymentLockError(error);
    }
    return await work(lock.client, deadlineAt, config.statement_timeout || 0);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (lock) {
      if (failed) await lock.release().catch(() => undefined);
      else await lock.release();
    }
  }
}
export async function tenantInstallLock<T>(
  client: pg.Client,
  tenantId: string,
  work: () => Promise<T>,
  deadlineAt: number,
  restoreStatementTimeoutMs: number,
): Promise<T> {
  try {
    await waitForAdvisoryLock(
      client,
      'SELECT pg_try_advisory_lock(hashtextextended($1,168)) AS locked',
      [tenantId],
      deadlineAt,
      restoreStatementTimeoutMs,
    );
  } catch (error) {
    // A late reply can acquire a session lock just before the deadline expires.
    // Undo it even when waitForAdvisoryLock rejects during timeout restoration.
    await client
      .query('SELECT pg_advisory_unlock(hashtextextended($1,168))', [tenantId])
      .catch(() => undefined);
    deploymentLockError(error);
  }
  let failed = false;
  try {
    return await work();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1,168))', [tenantId]);
    } catch (error) {
      if (!failed) throw error;
    }
  }
}

export async function transactionInstallLock(
  client: pg.Client,
  key: string,
  deadlineAt: number,
  restoreStatementTimeoutMs: number,
): Promise<void> {
  try {
    await waitForAdvisoryLock(
      client,
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1,168)) AS locked',
      [key],
      deadlineAt,
      restoreStatementTimeoutMs,
    );
  } catch (error) {
    deploymentLockError(error);
  }
}
export async function transaction<T>(
  client: pg.Client,
  principalId: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  await client.query('BEGIN');
  try {
    await beginDeploymentRequest(client, principalId);
    const result = await work();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value))
    throw new ModuleContractError('UUID required');
  return value;
}
export function record(
  value: unknown,
  allowed: string[],
  required: string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ModuleContractError('deployment request');
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).some((key) => !allowed.includes(key)) ||
    required.some((key) => !Object.hasOwn(r, key))
  )
    throw new ModuleContractError('deployment request fields');
  return r;
}
export function safeCode(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  return [
    'validation_failed',
    'not_found',
    'version_conflict',
    'idempotency_conflict',
    'permission_denied',
    'capability_not_installed',
    'policy_denied',
    'invalid_transition',
    'tenant_selection_required',
    'deployment_busy',
  ].includes(code)
    ? code
    : 'installation_failed';
}

export async function beginDeploymentRequest(
  client: pg.Client,
  principalId: string | undefined,
): Promise<void> {
  if (!principalId) throw new Error('authentication_required');
  uuid(principalId);
  await client.query('SELECT core.begin_request($1,NULL,$2,$3,$4,NULL)', [
    'platform',
    principalId,
    randomUUID(),
    randomUUID(),
  ]);
}
