import { CommandError, queryOne, type SqlClient } from '../sql.js';

/**
 * Coordinator commands for the tenant purge runner (migration 310). Each call is one
 * statement on the coordinator pool, so it commits on its own: a crash between calls
 * resumes from the phase recorded in core.tenant_purges.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHASES = new Set(['queue', 'rows', 'objects', 'finishing', 'done']);

function tenantId(input: Record<string, unknown>): string {
  const value = input['tenantId'];
  if (typeof value !== 'string' || !UUID.test(value)) throw new CommandError('validation_failed');
  return value;
}

function bounded(input: Record<string, unknown>, key: string, fallback: number, max: number) {
  const value = input[key] ?? fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max)
    throw new CommandError('validation_failed');
  return value;
}

function count(input: Record<string, unknown>, key: string): number {
  const value = input[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new CommandError('validation_failed');
  return value;
}

function jsonObject(input: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = input[key];
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new CommandError('validation_failed');
  return value as Record<string, unknown>;
}

export const TENANT_PURGE_COMMANDS = new Set([
  'coordinator.tenants.purge_pending',
  'coordinator.tenants.purge_status',
  'coordinator.tenants.purge_job_batch',
  'coordinator.tenants.purge_record_jobs',
  'coordinator.tenants.purge_advance',
  'coordinator.tenants.purge_rows',
  'coordinator.tenants.purge_record_objects',
  'coordinator.tenants.purge_receipt_fields',
  'coordinator.tenants.purge_finish',
]);

export async function dispatchTenantPurgeCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  switch (name) {
    case 'coordinator.tenants.purge_pending': {
      const result = await client.query<{ tenant_id: string }>(
        'SELECT t::text AS tenant_id FROM core.tenant_purge_pending($1::integer) AS t',
        [bounded(input, 'limit', 10, 100)],
      );
      return result.rows.map((row) => row.tenant_id);
    }
    case 'coordinator.tenants.purge_status': {
      const row = await queryOne<{ status: Record<string, unknown> | null }>(
        client,
        'SELECT core.tenant_purge_status($1::uuid) AS status',
        [tenantId(input)],
      );
      if (!row?.status) throw new CommandError('not_found');
      return row.status;
    }
    case 'coordinator.tenants.purge_job_batch': {
      const result = await client.query<{ queueName: string; jobId: string }>(
        `SELECT queue_name AS "queueName", job_id::text AS "jobId"
           FROM core.tenant_purge_job_batch($1::uuid, $2::integer)`,
        [tenantId(input), bounded(input, 'limit', 100, 1000)],
      );
      return result.rows;
    }
    case 'coordinator.tenants.purge_record_jobs':
      await client.query('SELECT core.tenant_purge_record_jobs($1::uuid, $2::integer)', [
        tenantId(input),
        count(input, 'deleted'),
      ]);
      return { recorded: true };
    case 'coordinator.tenants.purge_advance': {
      const phase = input['phase'];
      if (typeof phase !== 'string' || !PHASES.has(phase))
        throw new CommandError('validation_failed');
      await client.query('SELECT core.tenant_purge_advance($1::uuid, $2)', [
        tenantId(input),
        phase,
      ]);
      return { phase };
    }
    case 'coordinator.tenants.purge_rows': {
      const row = await queryOne<{ result: Record<string, unknown> | null }>(
        client,
        'SELECT core.tenant_purge_rows($1::uuid, $2::integer) AS result',
        [tenantId(input), bounded(input, 'limit', 500, 10000)],
      );
      return row?.result ?? { deleted: {}, remaining: false };
    }
    case 'coordinator.tenants.purge_record_objects':
      await client.query('SELECT core.tenant_purge_record_objects($1::uuid, $2::bigint)', [
        tenantId(input),
        count(input, 'deleted'),
      ]);
      return { recorded: true };
    case 'coordinator.tenants.purge_receipt_fields': {
      const row = await queryOne<{ fields: Record<string, unknown> | null }>(
        client,
        'SELECT core.tenant_purge_receipt_fields($1::uuid) AS fields',
        [tenantId(input)],
      );
      if (!row?.fields) throw new CommandError('not_found');
      return row.fields;
    }
    case 'coordinator.tenants.purge_finish': {
      const row = await queryOne<{ result: Record<string, unknown> | null }>(
        client,
        'SELECT core.tenant_purge_finish($1::uuid, $2::jsonb) AS result',
        [tenantId(input), JSON.stringify(jsonObject(input, 'receipt'))],
      );
      return row?.result ?? {};
    }
    default:
      throw new Error('route_not_found');
  }
}
