import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';
import {
  acceptRunQuery,
  claimDispatch,
  completeAttemptWithResult,
  failAttempt,
  ownerCallCreateWork,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';
import { RESULT_SHA } from './artifact-finalize-required.helpers.ts';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const port = 55478;
export const upgradePort = 55479;
export const upgradeVerifyPort = 55521;
export const CANARY = 'CANARY_agentdb-ws1-worker-event-producers_do_not_print';
export const UPGRADE_CANARY = 'CANARY_agentdb-ws1-worker-event-producers-upgrade_do_not_print';

export const INTERNAL_ATTRIBUTION_HELPERS = [
  'append_work_shape_attributed_event',
  'latest_attempt_execution_id',
] as const;

export const PRODUCER_FUNCTIONS = [
  'cmd_accept_query',
  'cmd_claim_work',
  'cmd_start_execution',
  'cmd_record_evidence',
  'cmd_finish_execution',
  'cmd_complete_attempt',
  'cmd_fail_attempt',
  'cmd_park_attempt',
  'cmd_create_checkpoint',
  'cmd_resume_task',
  'cmd_cancel_run',
  'cmd_grant_run_access',
  'cmd_revoke_run_grant',
  'cmd_expire_stale_work_attempts',
  'cmd_claim_due_timers',
] as const;

export const PUBLIC_WORKER_COMMANDS = ['cmd_start_execution', 'cmd_complete_attempt'] as const;

export const PUBLIC_TENANT_COMMANDS = ['cmd_cancel_run', 'cmd_grant_run_access'] as const;

export const PUBLIC_COORDINATOR_COMMANDS = [
  'cmd_expire_stale_work_attempts',
  'cmd_claim_due_timers',
] as const;

export type WorkerEventStack = WorkLineageStack;

export function requestHash(key: string) {
  return createHash('sha256').update(key, 'utf8').digest();
}

export async function startWorkerEventStack(): Promise<WorkerEventStack> {
  return startWorkLineageStack({
    project: 'agentdb-ws1-worker-event-producers',
    port,
    adminPort: 18232,
  });
}

export async function producerUsesLegacyAppend(
  name: string,
  customPort = port,
  stack?: WorkerEventStack,
) {
  const sql = `SELECT pg_get_functiondef(p.oid) AS def
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'core' AND p.proname = $1
      ORDER BY pg_get_function_identity_arguments(p.oid) DESC
      LIMIT 1;`;
  if (stack) {
    const result = await stack.ownerQuery(sql, [name]);
    return /core\.append_event\s*\(/.test(String(result.rows[0]?.['def'] ?? ''));
  }
  const out = await composeQuery(sql.replace('$1', `'${name}'`), {
    paths,
    env: {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: 'agentdb-ws1-worker-event-producers',
      POSTGRES_HOST_PORT: String(customPort),
      [ROLE_CANARY_ENV]: CANARY,
    },
  });
  return /core\.append_event\s*\(/.test(out.stdout);
}

export async function roleCanExecuteFunction(
  role: 'PUBLIC' | 'agentdb_api' | 'agentdb_coordinator',
  functionName: string,
  customPort = port,
  connection?: pg.ClientConfig,
) {
  const grantee = role === 'PUBLIC' ? 'public' : role;
  const client = new pg.Client({
    host: '127.0.0.1',
    port: customPort,
    password: CANARY,
    database: 'agentdb',
    ...connection,
    user: 'agentdb_migrator',
  });
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    const rows = await client.query<{ can: boolean }>(
      `SELECT has_function_privilege($1, p.oid, 'EXECUTE') AS can
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'core' AND p.proname = $2
        ORDER BY pg_get_function_identity_arguments(p.oid) DESC
        LIMIT 1`,
      [grantee, functionName],
    );
    return rows.rows[0]?.can === true;
  } finally {
    await client.end();
  }
}

export async function sqlRows<T extends Record<string, unknown>>(
  stack: WorkerEventStack,
  sql: string,
  params: unknown[] = [],
) {
  return (await stack.ownerQuery<T>(sql, params)).rows;
}

export async function sqlScalar<T>(
  stack: WorkerEventStack,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await sqlRows<Record<string, T>>(stack, sql, params);
  const first = rows[0];
  if (!first) return undefined;
  return Object.values(first)[0];
}

export async function streamPositions(
  stack: WorkerEventStack,
  tenantId: string,
  eventId: string,
): Promise<{ streamId: string; streamKey: string; position: number }[]> {
  const rows = await sqlRows<{ stream_id: string; stream_key: string; position: number }>(
    stack,
    `SELECT es.stream_id::text, es.stream_key, se.position::int
       FROM core.event_stream_entries se
       JOIN core.event_streams es ON es.stream_id = se.stream_id
      WHERE se.tenant_id = $1::uuid AND se.event_id = $2::uuid
      ORDER BY es.stream_key`,
    [tenantId, eventId],
  );
  return rows.map((row) => ({
    streamId: row.stream_id,
    streamKey: row.stream_key,
    position: row.position,
  }));
}

export async function objectLinks(stack: WorkerEventStack, tenantId: string, eventId: string) {
  const rows = await sqlRows<{ object_id: string; role_name: string }>(
    stack,
    `SELECT object_id::text, role_name
       FROM core.event_objects
      WHERE tenant_id = $1::uuid AND event_id = $2::uuid
      ORDER BY role_name`,
    [tenantId, eventId],
  );
  return rows.map((row) => ({ objectId: row.object_id, roleName: row.role_name }));
}

export async function latestEventId(
  stack: WorkerEventStack,
  tenantId: string,
  typeKey: string,
  extraWhere = 'true',
): Promise<string> {
  const eventId = await sqlScalar<string>(
    stack,
    `SELECT event_id::text FROM core.events
      WHERE tenant_id = $1::uuid AND type_key = $2 AND ${extraWhere}
      ORDER BY accepted_at DESC LIMIT 1`,
    [tenantId, typeKey],
  );
  if (!eventId) throw new Error(`missing event ${typeKey}`);
  return eventId;
}

export async function eventCountForType(
  stack: WorkerEventStack,
  tenantId: string,
  typeKey: string,
  extraWhere = 'true',
) {
  return Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = $2 AND ${extraWhere}`,
      [tenantId, typeKey],
    ),
  );
}

export async function coordinatorQuery<T extends Record<string, unknown>>(
  stack: WorkerEventStack,
  sql: string,
  params: unknown[] = [],
) {
  const client = new pg.Client({
    ...stack.apiConnection,
    user: 'agentdb_coordinator',
  });
  await client.connect();
  try {
    return await client.query<T>(sql, params);
  } finally {
    await client.end();
  }
}

export async function withWorkerRequest<T>(
  stack: WorkerEventStack,
  fn: (client: pg.Client) => Promise<T>,
  options?: { failpoint?: string; workerId?: string },
): Promise<T> {
  const client = new pg.Client({
    ...stack.apiConnection,
    user: 'agentdb_api',
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    if (options?.failpoint) {
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [options.failpoint]);
    }
    await client.query(`SELECT core.begin_request('worker', NULL, $1::uuid, $2::uuid, $3::uuid)`, [
      options?.workerId ?? stack.ids.worker1,
      randomUUID(),
      randomUUID(),
    ]);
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

export async function withTenantRequest<T>(
  stack: WorkerEventStack,
  fn: (client: pg.Client) => Promise<T>,
  options?: { failpoint?: string; principalId?: string },
): Promise<T> {
  const client = new pg.Client({
    ...stack.apiConnection,
    user: 'agentdb_api',
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    if (options?.failpoint) {
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [options.failpoint]);
    }
    await client.query(
      `SELECT core.begin_request('tenant', $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL)`,
      [stack.ids.tenantA, options?.principalId ?? stack.ids.ada, randomUUID(), randomUUID()],
    );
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

export async function eventPayload(
  stack: WorkerEventStack,
  tenantId: string,
  eventId: string,
): Promise<Record<string, unknown>> {
  const raw = await sqlScalar<string>(
    stack,
    `SELECT payload::text FROM core.events WHERE tenant_id = $1::uuid AND event_id = $2::uuid`,
    [tenantId, eventId],
  );
  return JSON.parse(raw ?? '{}') as Record<string, unknown>;
}

export async function seedDueTimer(
  stack: WorkerEventStack,
  caseId: string,
  waitId: string,
  timerId: string,
  taskId: string | null = null,
) {
  await stack.ownerQuery(
    `UPDATE core.cases SET lifecycle = 'waiting'
      WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
    [stack.ids.tenantA, caseId],
  );
  await stack.ownerQuery(
    `INSERT INTO core.waits (tenant_id, wait_id, case_id, task_id, kind, lifecycle, mandatory, due_at)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'time', 'pending', true, now() - interval '1 minute')`,
    [stack.ids.tenantA, waitId, caseId, taskId],
  );
  await stack.ownerQuery(
    `INSERT INTO core.timers (tenant_id, timer_id, wait_id, due_at, lifecycle)
     VALUES ($1::uuid, $2::uuid, $3::uuid, now() - interval '1 minute', 'scheduled')`,
    [stack.ids.tenantA, timerId, waitId],
  );
}

export function settlementStreamKeys(
  shape: 'run' | 'task' | 'run_plus_task',
  ids: Record<string, string>,
  executionId?: string,
) {
  const keys = shapeStreamKeys(shape, ids);
  if (executionId) keys.push(`execution:${executionId}`);
  return keys.sort();
}

export function shapeStreamKeys(
  shape: 'run' | 'task' | 'run_plus_task',
  ids: Record<string, string>,
) {
  const keys = ['tenant-audit'];
  if (shape === 'run') keys.push(`run:${ids.runId}`);
  if (shape === 'task') {
    keys.push(`case:${ids.caseId}`, `task:${ids.taskId}`);
  }
  if (shape === 'run_plus_task') {
    keys.push(`run:${ids.runId}`, `case:${ids.caseId}`, `task:${ids.taskId}`);
  }
  return keys.sort();
}

export async function queryCounts(stack: WorkerEventStack, tenantId: string) {
  const events = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.events WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const links = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.event_objects WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const positions = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.event_stream_entries WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  return { events, links, positions };
}

export async function runOnlyFlow(stack: WorkerEventStack, key: string) {
  const accepted = await acceptRunQuery(stack, key);
  expectStatus(accepted.status, 202);
  await stack.publishPending();
  const claim = await claimDispatch(stack, String(accepted.body['dispatchId']), `${key}-claim`);
  expectStatus(claim.status, 201);
  const exec = await stack.post(
    `/v1/worker/attempts/${claim.body['attemptId']}/executions`,
    {
      generation: claim.body['generation'],
    },
    stack.workerAttempt(String(claim.body['token']), `${key}-exec`),
  );
  expectStatus(exec.status, 201);
  return {
    runId: String(accepted.body['runId']),
    workItemId: String(accepted.body['workItemId']),
    dispatchId: String(accepted.body['dispatchId']),
    attemptId: String(claim.body['attemptId']),
    generation: Number(claim.body['generation']),
    token: String(claim.body['token']),
    executionId: String(exec.body['executionId']),
  };
}

export async function runPlusTaskFlow(stack: WorkerEventStack, key: string) {
  const opened = await stack.post('/v1/cases', { title: `${key} case` }, stack.ada(`${key}-case`));
  const caseId = String(opened.body['caseId']);
  const task = await stack.post(
    `/v1/cases/${caseId}/tasks`,
    { title: `${key} task` },
    stack.ada(`${key}-task`),
  );
  const taskId = String(task.body['taskId']);
  const accepted = await acceptRunQuery(stack, key, { caseId, taskId });
  expectStatus(accepted.status, 202);
  await stack.publishPending();
  const claim = await claimDispatch(stack, String(accepted.body['dispatchId']), `${key}-claim`);
  expectStatus(claim.status, 201);
  const exec = await stack.post(
    `/v1/worker/attempts/${claim.body['attemptId']}/executions`,
    {
      generation: claim.body['generation'],
    },
    stack.workerAttempt(String(claim.body['token']), `${key}-exec`),
  );
  expectStatus(exec.status, 201);
  return {
    runId: String(accepted.body['runId']),
    caseId,
    taskId,
    workItemId: String(accepted.body['workItemId']),
    dispatchId: String(accepted.body['dispatchId']),
    attemptId: String(claim.body['attemptId']),
    generation: Number(claim.body['generation']),
    token: String(claim.body['token']),
    executionId: String(exec.body['executionId']),
  };
}

export async function taskOnlyFlow(stack: WorkerEventStack, key: string) {
  const opened = await stack.post('/v1/cases', { title: `${key} case` }, stack.ada(`${key}-case`));
  const caseId = String(opened.body['caseId']);
  const task = await stack.post(
    `/v1/cases/${caseId}/tasks`,
    { title: `${key} task` },
    stack.ada(`${key}-task`),
  );
  const taskId = String(task.body['taskId']);
  const seed = await acceptRunQuery(stack, `${key}-seed`, { caseId, taskId });
  expectStatus(seed.status, 202);
  const poolRow = await stack.ownerQuery(
    `SELECT pool_id FROM core.agent_deployments WHERE tenant_id = $1::uuid AND status = 'active' LIMIT 1`,
    [stack.ids.tenantA],
  );
  const poolId = String(poolRow.rows[0]?.['pool_id']);
  const workItemId = randomUUID();
  const dispatchId = randomUUID();
  await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA, {
    workItemId,
    dispatchId,
    parentShape: 'task',
    caseId,
    taskId,
    poolId,
    generation: 2,
    rootWorkItemId: seed.body['rootWorkItemId'],
    supersedesWorkItemId: seed.body['workItemId'],
  });
  await stack.publishPending();
  const claim = await claimDispatch(stack, dispatchId, `${key}-claim`);
  expectStatus(claim.status, 201);
  const exec = await stack.post(
    `/v1/worker/attempts/${claim.body['attemptId']}/executions`,
    {
      generation: claim.body['generation'],
    },
    stack.workerAttempt(String(claim.body['token']), `${key}-exec`),
  );
  expectStatus(exec.status, 201);
  return {
    caseId,
    taskId,
    workItemId,
    dispatchId,
    attemptId: String(claim.body['attemptId']),
    generation: Number(claim.body['generation']),
    token: String(claim.body['token']),
    executionId: String(exec.body['executionId']),
  };
}

export async function completeFlow(
  stack: WorkerEventStack,
  ctx: { attemptId: string; generation: number; token: string },
  key: string,
) {
  return completeAttemptWithResult(stack, ctx, key, RESULT_SHA);
}

export { acceptRunQuery, claimDispatch, failAttempt, RESULT_SHA };

function expectStatus(actual: number, expected: number) {
  if (actual !== expected) {
    throw new Error(`expected status ${expected}, got ${actual}`);
  }
}
