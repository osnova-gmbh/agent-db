import { fixtureConnection, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { composePaths } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const port = 55476;
export const upgradePort = 55477;
export const CANARY = 'CANARY_case_task_event_producers_do_not_print';
export const TENANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const MEMBER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const WORKSPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const TENANT_AUDIT = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

export const env = {
  ...process.env,
  [ROLE_CANARY_ENV]: CANARY,
  AGENTDB_COMPOSE_PROJECT: 'agentdb-ws1-case-task-producers',
  POSTGRES_HOST_PORT: String(port),
  AGENTDB_PG_VOLUME: 'agentdb_ws1_case_task_producers_pg',
  AGENTDB_PG_NETWORK: 'agentdb_ws1_case_task_producers_net',
};

export const INTERNAL_ATTRIBUTION_HELPERS = [
  'tenant_audit_stream_id',
  'append_case_attributed_event',
  'append_task_attributed_event',
  'append_wait_attributed_event',
  'append_task_dependency_attributed_event',
] as const;

export const PUBLIC_TENANT_COMMANDS = [
  'cmd_create_case',
  'cmd_transition_task',
  'cmd_add_task_dependency',
] as const;

export const PRODUCER_FUNCTIONS = [
  'cmd_create_case',
  'cmd_transition_case',
  'cmd_complete_case',
  'cmd_cancel_case',
  'cmd_reopen_case',
  'cmd_mutate_participant',
  'cmd_create_task',
  'cmd_transition_task',
  'cmd_assign_task',
  'cmd_add_task_dependency',
  'cmd_create_wait',
  'cmd_finish_wait',
  'cmd_request_attention',
  'cmd_resolve_attention',
  'expire_due_waits',
] as const;

export function requestHash(key: string) {
  return createHash('sha256').update(key, 'utf8').digest();
}

export function apiClient(customPort = port): pg.Client {
  return new pg.Client(
    fixtureConnection(env, {
      host: '127.0.0.1',
      port: customPort,
      user: 'agentdb_api',
      password: CANARY,
      database: 'agentdb',
    }),
  );
}

export async function seedTenantFixtures(overrideEnv: Record<string, string | undefined> = env) {
  await composeQuery(
    `INSERT INTO core.principals (principal_id, kind, status, display_name)
     VALUES
       ('${ACTOR}', 'user', 'active', 'Case task actor'),
       ('${MEMBER}', 'user', 'active', 'Case task member')
     ON CONFLICT (principal_id) DO NOTHING;
     INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
     VALUES ('${TENANT}', 'case-task-producers', 'Case Task Producers', 'active', 1)
     ON CONFLICT (tenant_id) DO NOTHING;
     INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
     VALUES ('${TENANT}', '${WORKSPACE}', 'default', 'Default', true, 'active')
     ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
     INSERT INTO core.memberships (
       tenant_id, membership_id, principal_id, workspace_id, role_name, valid_from
     ) VALUES
       ('${TENANT}', '${randomUUID()}', '${ACTOR}', '${WORKSPACE}', 'tenant_admin', clock_timestamp()),
       ('${TENANT}', '${randomUUID()}', '${MEMBER}', '${WORKSPACE}', 'member', clock_timestamp())
     ON CONFLICT DO NOTHING;
     INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
     VALUES ('${TENANT}', '${TENANT_AUDIT}', 'tenant-audit', 0, decode(repeat('00', 32), 'hex'))
     ON CONFLICT (stream_id) DO NOTHING;`,
    { paths, env: { ...process.env, ...overrideEnv } },
  );
}

export async function withRequest<T>(
  fn: (client: pg.Client) => Promise<T>,
  options?: { failpoint?: string; principalId?: string; correlationId?: string; port?: number },
): Promise<T> {
  const client = apiClient(options?.port);
  await client.connect();
  try {
    await client.query('BEGIN');
    if (options?.failpoint) {
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [options.failpoint]);
    }
    await beginRequest(client, {
      scope: 'tenant',
      tenantId: TENANT,
      principalId: options?.principalId ?? ACTOR,
      requestId: randomUUID(),
      correlationId: options?.correlationId ?? randomUUID(),
    });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

export async function runCommand(client: pg.Client, sql: string, params: unknown[] = []) {
  const row = await client.query(sql, params);
  return row.rows[0] ?? {};
}

export async function createCase(
  client: pg.Client,
  caseId: string,
  key: string,
  title = 'Test case',
) {
  return runCommand(client, `SELECT core.cmd_create_case($1::uuid, $2, $3, $4) AS result`, [
    caseId,
    title,
    key,
    requestHash(key),
  ]);
}

export async function createTask(
  client: pg.Client,
  taskId: string,
  caseId: string,
  key: string,
  title = 'Test task',
) {
  return runCommand(
    client,
    `SELECT core.cmd_create_task($1::uuid, $2::uuid, $3, true, $4, $5) AS result`,
    [taskId, caseId, title, key, requestHash(key)],
  );
}

export async function transitionTask(
  client: pg.Client,
  taskId: string,
  expectedVersion: number,
  lifecycle: string,
  key: string,
) {
  return runCommand(client, `SELECT core.cmd_transition_task($1::uuid, $2, $3, $4, $5) AS result`, [
    taskId,
    expectedVersion,
    lifecycle,
    key,
    requestHash(key),
  ]);
}

export async function createWait(
  client: pg.Client,
  waitId: string,
  caseId: string,
  taskId: string | null,
  key: string,
  dueAt: string,
) {
  return runCommand(
    client,
    `SELECT core.cmd_create_wait($1::uuid, $2::uuid, $3::uuid, $4, $5::timestamptz, true, $6, $7) AS result`,
    [waitId, caseId, taskId, 'time', dueAt, key, requestHash(key)],
  );
}

export async function queryCounts(tenantId = TENANT) {
  const out = await composeQuery(
    `SELECT
       (SELECT count(*)::int FROM core.events WHERE tenant_id = '${tenantId}') AS events,
       (SELECT count(*)::int FROM core.event_objects WHERE tenant_id = '${tenantId}') AS links,
       (SELECT count(*)::int FROM core.event_stream_entries WHERE tenant_id = '${tenantId}') AS positions;`,
    { paths, env: { ...process.env, ...env } },
  );
  const match = out.stdout.match(/(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)/);
  return {
    events: Number(match?.[1] ?? 0),
    links: Number(match?.[2] ?? 0),
    positions: Number(match?.[3] ?? 0),
  };
}

export function migratorClient(customPort = port): pg.Client {
  return new pg.Client(
    fixtureConnection(env, {
      host: '127.0.0.1',
      port: customPort,
      user: 'agentdb_migrator',
      password: CANARY,
      database: 'agentdb',
    }),
  );
}

export async function sqlRows<T extends Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  customPort = port,
) {
  const client = migratorClient(customPort);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

export async function sqlScalar<T>(sql: string, params: unknown[] = [], customPort = port) {
  const rows = await sqlRows<Record<string, T>>(sql, params, customPort);
  const first = rows[0];
  if (!first) return undefined;
  return Object.values(first)[0];
}

export async function streamPositions(
  tenantId: string,
  eventId: string,
  customPort = port,
): Promise<{ streamId: string; streamKey: string; position: number }[]> {
  const rows = await sqlRows<{ stream_id: string; stream_key: string; position: number }>(
    `SELECT es.stream_id::text, es.stream_key, se.position::int
       FROM core.event_stream_entries se
       JOIN core.event_streams es ON es.stream_id = se.stream_id
      WHERE se.tenant_id = $1::uuid AND se.event_id = $2::uuid
      ORDER BY es.stream_key`,
    [tenantId, eventId],
    customPort,
  );
  return rows.map((row) => ({
    streamId: row.stream_id,
    streamKey: row.stream_key,
    position: row.position,
  }));
}

export async function objectLinks(eventId: string, customPort = port) {
  const rows = await sqlRows<{ object_id: string; role_name: string }>(
    `SELECT object_id::text, role_name
       FROM core.event_objects
      WHERE tenant_id = $1::uuid AND event_id = $2::uuid
      ORDER BY role_name`,
    [TENANT, eventId],
    customPort,
  );
  return rows.map((row) => ({ objectId: row.object_id, roleName: row.role_name }));
}

export async function latestEventId(
  typeKey: string,
  extraWhere = 'true',
  customPort = port,
): Promise<string> {
  const eventId = await sqlScalar<string>(
    `SELECT event_id::text FROM core.events
      WHERE tenant_id = $1::uuid AND type_key = $2 AND ${extraWhere}
      ORDER BY accepted_at DESC LIMIT 1`,
    [TENANT, typeKey],
    customPort,
  );
  if (!eventId) throw new Error(`missing event ${typeKey}`);
  return eventId;
}

export async function ownerExpireDueWaits(caseId: string, customPort = port) {
  const client = migratorClient(customPort);
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    await client.query(
      `SELECT core.begin_request($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, NULL)`,
      ['tenant', TENANT, ACTOR, randomUUID(), randomUUID()],
    );
    await client.query(`SELECT core.expire_due_waits($1::uuid)`, [caseId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

export async function producerUsesLegacyAppend(name: string) {
  const out = await composeQuery(
    `SELECT pg_get_functiondef(p.oid) AS def
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'core' AND p.proname = '${name}'
      ORDER BY pg_get_function_identity_arguments(p.oid) DESC
      LIMIT 1;`,
    { paths, env: { ...process.env, ...env } },
  );
  return /core\.append_event\s*\(/.test(out.stdout);
}

export async function producerBodyMatches(name: string, pattern: RegExp) {
  const out = await composeQuery(
    `SELECT pg_get_functiondef(p.oid) AS def
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'core' AND p.proname = '${name}'
      ORDER BY pg_get_function_identity_arguments(p.oid) DESC
      LIMIT 1;`,
    { paths, env: { ...process.env, ...env } },
  );
  return pattern.test(out.stdout);
}

export async function roleCanExecuteFunction(
  role: 'PUBLIC' | 'agentdb_api' | 'agentdb_coordinator',
  functionName: string,
) {
  const grantee = role === 'PUBLIC' ? 'public' : role;
  const rows = await sqlRows<{ can: boolean }>(
    `SELECT has_function_privilege($1, p.oid, 'EXECUTE') AS can
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'core' AND p.proname = $2
      ORDER BY pg_get_function_identity_arguments(p.oid) DESC
      LIMIT 1`,
    [grantee, functionName],
  );
  return rows[0]?.can === true;
}

export async function addTaskDependency(
  client: pg.Client,
  dependencyId: string,
  successorId: string,
  predecessorId: string,
  key: string,
) {
  return runCommand(
    client,
    `SELECT core.cmd_add_task_dependency($1::uuid, $2::uuid, $3::uuid, $4, $5) AS result`,
    [dependencyId, successorId, predecessorId, key, requestHash(key)],
  );
}
