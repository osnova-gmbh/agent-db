import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import {
  prepareQueryInput,
  RESULT_SHA,
  seedWorkerSettlementArtifacts,
} from './artifact-finalize-required.helpers.ts';

export type WorkLineageStack = ActionArtifactStack;

export async function startWorkLineageStack(options: {
  project: string;
  port: number;
  adminPort: number;
  isolatedDatabase?: string;
  historicalMigrationCeiling?: 199;
  legacyDefaultPoolId?: () => string | undefined;
}): Promise<WorkLineageStack> {
  const stack = await startActionArtifactStack(options);
  try {
    const tenantId = stack.ids.tenantA;
    if (!tenantId) throw new Error('Work-lineage fixture is missing its seeded tenant identity');
    await seedWorkerSettlementArtifacts(stack.ownerQuery, tenantId);
    return stack;
  } catch (error) {
    try {
      await stack.stop();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Work-lineage fixture setup and cleanup failed',
      );
    }
    throw error;
  }
}

export async function countTable(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  table: string,
): Promise<number> {
  const row = await ownerQuery(`SELECT count(*)::int AS n FROM core.${table};`);
  return Number(row.rows[0]?.['n'] ?? 0);
}

export async function acceptRunQuery(
  stack: WorkLineageStack,
  key: string,
  body: Record<string, unknown> = {},
) {
  const nonce = randomUUID();
  const payload: Record<string, unknown> = {
    installationId: stack.ids.installationA,
    ...body,
  };
  const rawInput = payload.input as { text?: string; sha256?: string } | undefined;
  if (rawInput) {
    payload.input = await prepareQueryInput(stack, rawInput, `${key}-in`);
  } else if (!('input' in body)) {
    payload.input = await prepareQueryInput(stack, { text: key }, `${key}-in`);
  }
  return stack.post('/v1/queries', payload, stack.ada(`${key}-${nonce}`));
}

export async function acceptRunQueryRaw(
  stack: WorkLineageStack,
  key: string,
  body: Record<string, unknown>,
) {
  const nonce = randomUUID();
  return stack.post(
    '/v1/queries',
    { installationId: stack.ids.installationA, ...body },
    stack.ada(`${key}-${nonce}`),
  );
}

export async function claimDispatch(stack: WorkLineageStack, dispatchId: string, key: string) {
  const bound = await stack.ownerQuery(
    `SELECT d.pgboss_job_id, COALESCE(r.pool_id,w.pool_id) AS pool_id
       FROM core.queue_dispatches d
       JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
       LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
      WHERE d.dispatch_id = $1::uuid`,
    [dispatchId],
  );
  if (!bound.rows[0]?.['pgboss_job_id']) {
    await stack.admitFixtureDispatch(dispatchId);
  }
  const poolId = bound.rows[0]?.['pool_id'];
  if (typeof poolId !== 'string') throw new Error(`missing route pool for ${dispatchId}`);
  const claim = await stack.withOnlyFixtureDispatch(dispatchId, () =>
    stack.post('/v1/worker/claims', { poolId }, stack.worker('worker-1', key)),
  );
  if (claim.status === 201 && claim.body['dispatchId'] !== dispatchId) {
    throw new Error(`claimed a different dispatch than ${dispatchId}`);
  }
  return claim;
}

export async function completeAttemptWithResult(
  stack: WorkLineageStack,
  ctx: { attemptId: string; generation: number; token: string },
  key: string,
  resultSha256: string = RESULT_SHA,
) {
  return stack.post(
    `/v1/worker/attempts/${ctx.attemptId}/complete`,
    { generation: ctx.generation, resultSha256 },
    stack.workerAttempt(ctx.token, key),
  );
}

export async function failAttempt(
  stack: WorkLineageStack,
  ctx: { attemptId: string; generation: number; token: string },
  key: string,
) {
  return stack.post(
    `/v1/worker/attempts/${ctx.attemptId}/fail`,
    { generation: ctx.generation },
    stack.workerAttempt(ctx.token, key),
  );
}

export async function readWorkLineage(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  workItemId: string,
) {
  const row = await ownerQuery(
    `SELECT work_item_id, parent_shape, root_work_item_id, supersedes_work_item_id,
            settlement_kind, lifecycle, generation
       FROM core.work_items WHERE work_item_id = $1::uuid`,
    [workItemId],
  );
  return row.rows[0] ?? {};
}

export async function ownerCallCreateWork(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
  args: {
    workItemId: string;
    dispatchId: string;
    parentShape: string;
    runId?: string | null;
    caseId?: string | null;
    taskId?: string | null;
    poolId: string;
    generation?: number;
    rootWorkItemId?: string | null;
    supersedesWorkItemId?: string | null;
    predecessorRequiredLifecycle?: string | null;
    outboxExtra?: Record<string, unknown> | null;
  },
) {
  return ownerQuery(
    `SELECT core.create_work_with_dispatch(
       $1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6::uuid, $7::uuid, $8::uuid, $9,
       $10::uuid, $11::uuid, NULL, NULL, NULL, $13::jsonb, $12)`,
    [
      tenantId,
      args.workItemId,
      args.dispatchId,
      args.parentShape,
      args.runId ?? null,
      args.caseId ?? null,
      args.taskId ?? null,
      args.poolId,
      args.generation ?? 1,
      args.rootWorkItemId !== undefined ? args.rootWorkItemId : args.workItemId,
      args.supersedesWorkItemId ?? null,
      args.predecessorRequiredLifecycle ?? null,
      JSON.stringify(args.outboxExtra ?? {}),
    ],
  );
}
