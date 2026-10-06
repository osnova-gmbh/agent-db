import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { acquireCoreMigrationLock, type LockSession } from '@agentdb/db-core';
import { ModuleContractError } from '@agentdb/module-kit';
export const DEPLOYMENT_PRINCIPAL = '11111111-1111-1111-1111-111111111111';
export async function moduleSession<T>(
  config: pg.ClientConfig,
  work: (client: pg.Client) => Promise<T>,
): Promise<T> {
  let lock: LockSession | undefined;
  try {
    lock = await acquireCoreMigrationLock(config);
    return await work(lock.client);
  } finally {
    if (lock) await lock.release();
  }
}
export async function tenantInstallLock<T>(
  client: pg.Client,
  tenantId: string,
  work: () => Promise<T>,
): Promise<T> {
  await client.query('SELECT pg_advisory_lock(hashtextextended($1,168))', [tenantId]);
  try {
    return await work();
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtextextended($1,168))', [tenantId]);
  }
}
export async function transaction<T>(client: pg.Client, work: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query('SELECT core.begin_request($1,NULL,$2,$3,$4,NULL)', [
      'platform',
      DEPLOYMENT_PRINCIPAL,
      randomUUID(),
      randomUUID(),
    ]);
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
  ].includes(code)
    ? code
    : 'installation_failed';
}
