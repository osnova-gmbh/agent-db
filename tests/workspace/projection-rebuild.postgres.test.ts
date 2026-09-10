import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCoordinatorCommandPort,
  rebuildProjection,
} from '../../packages/database/src/index.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { acceptRunQuery } from './work-lineage-settlement-kind.helpers.ts';
import { acceptIntake } from './ws2-intake-case-graph.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

const project = 'agentdb-ws1-projection-rebuild';
const port = 55504;
const canary = `CANARY_${project}_do_not_print`;

describe('declared projection rebuild on PostgreSQL 17', () => {
  let stack: QueryWaitStack;
  let coordinatorPool: pg.Pool;
  let apiPool: pg.Pool;
  let commands: ReturnType<typeof createCoordinatorCommandPort>;
  let coordinator: ReturnType<typeof createCoordinator>;
  let caseId: string;
  let taskId: string;
  let runId: string;

  beforeAll(async () => {
    stack = await startQueryWaitStack({ project, port, adminPort: 18104 });
    coordinatorPool = new pg.Pool({
      host: '127.0.0.1',
      port,
      user: 'agentdb_coordinator',
      password: canary,
      database: 'agentdb',
      max: 4,
    });
    apiPool = new pg.Pool({
      host: '127.0.0.1',
      port,
      user: 'agentdb_api',
      password: canary,
      database: 'agentdb',
      max: 2,
    });
    commands = createCoordinatorCommandPort(coordinatorPool, { instanceId: project });
    coordinator = createCoordinator({
      commands,
      queue: {
        capability: 'coordinator-queue',
        start: async () => undefined,
        publish: async () => undefined,
        schedule: async () => undefined,
        redrive: async () => undefined,
        reconcile: async () => undefined,
      },
      artifacts: {
        capability: 'coordinator-artifact-retention',
        deleteClaimed: async () => undefined,
        reconcile: async () => undefined,
      },
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
      instanceId: project,
    });
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Projection rebuild case' },
      stack.ada('projection-case'),
    );
    expect(opened.status).toBe(201);
    caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Projection rebuild task' },
      stack.ada('projection-task'),
    );
    expect(task.status).toBe(201);
    taskId = String(task.body['taskId']);
    const accepted = await acceptRunQuery(stack, 'projection-run');
    expect(accepted.status).toBe(202);
    runId = String(accepted.body['runId']);
  }, 240_000);

  afterAll(async () => {
    await coordinatorPool?.end().catch(() => undefined);
    await apiPool?.end().catch(() => undefined);
    await stack?.stop().catch(() => undefined);
  }, 120_000);

  async function state(table: 'cases' | 'tasks' | 'runs', idColumn: string, id: string) {
    const row = await stack.ownerQuery(
      `SELECT lifecycle, version::int,
              ${table === 'runs' ? 'result_artifact_id::text' : 'NULL::text'} AS result_artifact_id
         FROM core.${table}
        WHERE tenant_id = $1::uuid AND ${idColumn} = $2::uuid`,
      [stack.ids.tenantA, id],
    );
    return row.rows[0] as {
      lifecycle: string;
      version: number;
      result_artifact_id: string | null;
    };
  }

  async function counts() {
    const row = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.outbox_messages WHERE tenant_id = $1::uuid) AS outbox,
         (SELECT count(*)::int FROM core.queue_dispatches WHERE tenant_id = $1::uuid) AS dispatches,
         (SELECT count(*)::int FROM core.actions WHERE tenant_id = $1::uuid) AS actions,
         (SELECT count(*)::int FROM core.work_attempts WHERE tenant_id = $1::uuid) AS attempts`,
      [stack.ids.tenantA],
    );
    return row.rows[0];
  }

  async function failAt(failpoint: string) {
    const claim = (await commands.execute({
      name: 'coordinator.maintenance.claim',
      input: {
        jobKind: 'projection.rebuild',
        resourceType: 'tenant',
        resourceId: stack.ids.tenantA,
        claimedBy: project,
        leaseSeconds: 300,
      },
      fence: 'projection-rebuild',
    })) as { claimId: string; generation: number; token: Buffer };
    const client = await coordinatorPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [failpoint]);
      await expect(
        rebuildProjection(client, {
          projectionKey: 'case.lifecycle',
          tenantId: stack.ids.tenantA,
          scopeId: caseId,
          claim,
        }),
      ).rejects.toThrow(/failpoint/);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    await commands.execute({
      name: 'coordinator.projection.rebuild_failure',
      input: {
        projectionKey: 'case.lifecycle',
        tenantId: stack.ids.tenantA,
        scopeId: caseId,
        ...claim,
        errorCode: 'failpoint',
      },
      fence: 'projection-rebuild',
    });
    await commands.execute({
      name: 'coordinator.maintenance.fail',
      input: { ...claim, error: { code: 'failpoint' } },
      fence: 'projection-rebuild',
    });
  }

  it('reconstructs case, task, and run lifecycle state with deterministic commitments', async () => {
    await stack.ownerQuery(
      `UPDATE core.cases SET lifecycle = 'waiting', version = 99
        WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
      [stack.ids.tenantA, caseId],
    );
    await stack.ownerQuery(
      `UPDATE core.tasks SET lifecycle = 'cancelled', version = 99
        WHERE tenant_id = $1::uuid AND task_id = $2::uuid`,
      [stack.ids.tenantA, taskId],
    );
    await stack.ownerQuery(
      `UPDATE core.runs SET lifecycle = 'cancelled', version = 99
        WHERE tenant_id = $1::uuid AND run_id = $2::uuid`,
      [stack.ids.tenantA, runId],
    );
    const before = await counts();
    const requests = [
      { projectionKey: 'case.lifecycle' as const, scopeId: caseId },
      { projectionKey: 'task.lifecycle' as const, scopeId: taskId },
      { projectionKey: 'run.lifecycle' as const, scopeId: runId },
    ];
    const first = [];
    for (const request of requests) {
      first.push(await coordinator.rebuildProjection({ ...request, tenantId: stack.ids.tenantA }));
    }
    expect(first.map((result) => result['projectionCommitment'])).toEqual([
      '6085b19080799eb541f9c01b7d2c804666df382d5b1fc0fa545b839f95932706',
      'abe38b109091405ae30f9b71bbe2d790eb314dc2c312d36a28a0ff41a0be05cd',
      'bd8c93e6fc6d3fa42042f11d8ed5542e78adbc6a288e5ebfac4191c1e6442023',
    ]);
    expect(await state('cases', 'case_id', caseId)).toMatchObject({
      lifecycle: 'open',
      version: 1,
    });
    expect(await state('tasks', 'task_id', taskId)).toMatchObject({
      lifecycle: 'ready',
      version: 1,
    });
    expect(await state('runs', 'run_id', runId)).toMatchObject({
      lifecycle: 'queued',
      version: 1,
      result_artifact_id: null,
    });
    const second = [];
    for (const request of requests) {
      second.push(await coordinator.rebuildProjection({ ...request, tenantId: stack.ids.tenantA }));
    }
    expect(second.map((result) => result['projectionCommitment'])).toEqual(
      first.map((result) => result['projectionCommitment']),
    );
    expect(second.every((result) => result['matchedBeforeSwap'] === true)).toBe(true);
    expect(await counts()).toEqual(before);
    const audits = await stack.ownerQuery(
      `SELECT type_key, count(*)::int AS count
         FROM core.events
        WHERE tenant_id = $1::uuid AND type_key LIKE 'projection.rebuild.%'
        GROUP BY type_key`,
      [stack.ids.tenantA],
    );
    expect(Object.fromEntries(audits.rows.map((row) => [row['type_key'], row['count']]))).toEqual({
      'projection.rebuild.started': 6,
      'projection.rebuild.completed': 6,
    });
  }, 90_000);

  it('rebuilds a triage run from its admission event', async () => {
    const accepted = await acceptIntake(stack, 'projection-triage-run');
    const intakeId = String(accepted.response.body['intakeId']);
    const triage = await stack.post(
      `/v1/case-intakes/${intakeId}/triage`,
      { installationId: stack.ids.installationA },
      stack.ada('projection-triage-admit'),
    );
    expect(triage.status).toBe(202);
    const triageRunId = String(triage.body['runId']);
    await stack.ownerQuery(
      `UPDATE core.runs SET lifecycle = 'cancelled', version = 99
        WHERE tenant_id = $1::uuid AND run_id = $2::uuid`,
      [stack.ids.tenantA, triageRunId],
    );
    const rebuilt = await coordinator.rebuildProjection({
      projectionKey: 'run.lifecycle',
      tenantId: stack.ids.tenantA,
      scopeId: triageRunId,
    });
    expect(rebuilt['matchedBeforeSwap']).toBe(false);
    expect(await state('runs', 'run_id', triageRunId)).toMatchObject({
      lifecycle: 'queued',
      version: 1,
      result_artifact_id: null,
    });
  }, 90_000);

  it('refuses to start while tenant queue publication is in flight', async () => {
    const marked = await stack.ownerQuery(
      `UPDATE core.outbox_messages
          SET lifecycle = 'publishing',
              claimed_by = $2,
              lease_expires_at = clock_timestamp() + interval '5 minutes'
        WHERE outbox_id = (
          SELECT outbox_id
            FROM core.outbox_messages
           WHERE tenant_id = $1::uuid AND lifecycle = 'pending'
           ORDER BY created_at
           LIMIT 1
        )
      RETURNING outbox_id::text`,
      [stack.ids.tenantA, project],
    );
    const outboxId = String(marked.rows[0]?.['outbox_id']);
    expect(outboxId).toMatch(/^[0-9a-f-]{36}$/);
    try {
      await expect(
        coordinator.rebuildProjection({
          projectionKey: 'case.lifecycle',
          tenantId: stack.ids.tenantA,
          scopeId: caseId,
        }),
      ).rejects.toThrow('conflict');
    } finally {
      await stack.ownerQuery(
        `UPDATE core.outbox_messages
            SET lifecycle = 'pending',
                claimed_by = NULL,
                claim_token_hash = NULL,
                lease_expires_at = NULL
          WHERE tenant_id = $1::uuid AND outbox_id = $2::uuid`,
        [stack.ids.tenantA, outboxId],
      );
    }
  }, 60_000);

  it.each(['before_projection_shadow_swap', 'after_projection_shadow_swap'])(
    'rolls back the live projection at %s',
    async (failpoint) => {
      await stack.ownerQuery(
        `UPDATE core.cases SET lifecycle = 'waiting', version = 77
          WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
        [stack.ids.tenantA, caseId],
      );
      const before = await state('cases', 'case_id', caseId);
      await failAt(failpoint);
      expect(await state('cases', 'case_id', caseId)).toEqual(before);
      await coordinator.rebuildProjection({
        projectionKey: 'case.lifecycle',
        tenantId: stack.ids.tenantA,
        scopeId: caseId,
      });
    },
    60_000,
  );

  it('fails explicitly for history above the registered event cutline', async () => {
    const eventId = randomUUID();
    const auditStream = await stack.ownerQuery(
      `SELECT stream_id::text FROM core.event_streams
        WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `WITH registered AS (
         INSERT INTO core.event_type_versions (type_key, type_version, contract)
         VALUES ('case.transitioned', 2, '{"version":2,"typeKey":"case.transitioned"}')
         RETURNING type_version
       ), adopted AS (
         SELECT core.adopt_system_context() FROM registered
       )
       SELECT core.append_event_attributed(
         $1::uuid, $2::uuid, 'case.transitioned', 2, '{"lifecycle":"waiting"}'::jsonb,
         jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
         jsonb_build_array(
           jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit'),
           jsonb_build_object('streamId', $3::uuid, 'streamKey', 'case:' || $3::text)
         ),
         'internal', 1, 1, 1, NULL, NULL, $5, NULL, NULL
       )
       FROM adopted`,
      [
        stack.ids.tenantA,
        eventId,
        caseId,
        String(auditStream.rows[0]?.['stream_id']),
        `unsupported:${eventId}`,
      ],
    );
    const before = await state('cases', 'case_id', caseId);
    await expect(
      coordinator.rebuildProjection({
        projectionKey: 'case.lifecycle',
        tenantId: stack.ids.tenantA,
        scopeId: caseId,
      }),
    ).rejects.toThrow('capability_not_installed');
    expect(await state('cases', 'case_id', caseId)).toEqual(before);
    const failed = await stack.ownerQuery(
      `SELECT count(*)::int AS count FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'projection.rebuild.failed'`,
      [stack.ids.tenantA],
    );
    expect(Number(failed.rows[0]?.['count'])).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('fails explicitly for an event type outside the registered reducer', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Unsupported reducer history' },
      stack.ada('projection-unsupported-type'),
    );
    expect(opened.status).toBe(201);
    const unsupportedCaseId = String(opened.body['caseId']);
    const eventId = randomUUID();
    const auditStream = await stack.ownerQuery(
      `SELECT stream_id::text FROM core.event_streams
        WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
      [stack.ids.tenantA],
    );
    await stack.ownerQuery(
      `WITH adopted AS (
         SELECT core.adopt_system_context()
       )
       SELECT core.append_event_attributed(
         $1::uuid, $2::uuid, 'artifact.finalized', 1, '{}'::jsonb,
         jsonb_build_array(jsonb_build_object('objectId', $3::uuid, 'roleName', 'subject')),
         jsonb_build_array(
           jsonb_build_object('streamId', $4::uuid, 'streamKey', 'tenant-audit'),
           jsonb_build_object('streamId', $3::uuid, 'streamKey', 'case:' || $3::text)
         ),
         'internal', 1, 1, 1, NULL, NULL, $5, NULL, NULL
       )
       FROM adopted`,
      [
        stack.ids.tenantA,
        eventId,
        unsupportedCaseId,
        String(auditStream.rows[0]?.['stream_id']),
        `unsupported-type:${eventId}`,
      ],
    );
    const before = await state('cases', 'case_id', unsupportedCaseId);
    await expect(
      coordinator.rebuildProjection({
        projectionKey: 'case.lifecycle',
        tenantId: stack.ids.tenantA,
        scopeId: unsupportedCaseId,
      }),
    ).rejects.toThrow('capability_not_installed');
    expect(await state('cases', 'case_id', unsupportedCaseId)).toEqual(before);
  }, 60_000);

  it('fails explicitly for incomplete stream history', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Incomplete rebuild history' },
      stack.ada('projection-incomplete-history'),
    );
    expect(opened.status).toBe(201);
    const incompleteCaseId = String(opened.body['caseId']);
    await stack.ownerQuery(
      `UPDATE core.event_streams
          SET current_position = current_position + 1
        WHERE tenant_id = $1::uuid AND stream_id = $2::uuid`,
      [stack.ids.tenantA, incompleteCaseId],
    );
    const before = await state('cases', 'case_id', incompleteCaseId);
    await expect(
      coordinator.rebuildProjection({
        projectionKey: 'case.lifecycle',
        tenantId: stack.ids.tenantA,
        scopeId: incompleteCaseId,
      }),
    ).rejects.toThrow('validation_failed');
    expect(await state('cases', 'case_id', incompleteCaseId)).toEqual(before);
  }, 60_000);

  it('denies API invocation and blocks tenant dispatch while a rebuild claim is active', async () => {
    await expect(
      apiPool.query(
        `SELECT core.cmd_rebuild_projection(
          'case.lifecycle', $1::uuid, $2::uuid, $3::uuid, $4, 1
        )`,
        [stack.ids.tenantA, caseId, randomUUID(), randomBytes(32)],
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      apiPool.query(`SELECT core.projection_rebuild_active($1::uuid)`, [stack.ids.tenantA]),
    ).rejects.toMatchObject({ code: '42501' });
    const claim = (await commands.execute({
      name: 'coordinator.maintenance.claim',
      input: {
        jobKind: 'projection.rebuild',
        resourceType: 'tenant',
        resourceId: stack.ids.tenantA,
        claimedBy: project,
        leaseSeconds: 300,
      },
      fence: 'projection-rebuild',
    })) as { claimId: string; generation: number; token: Buffer };
    await expect(
      commands.execute({
        name: 'coordinator.outbox.claim',
        input: { limit: 20, claimedBy: project },
        fence: 'outbox',
      }),
    ).rejects.toThrow('conflict');
    await expect(
      stack.ownerQuery(
        `WITH marker AS (
           SELECT set_config('agentdb.projection_rebuild_tenant', $1, true)
         )
         UPDATE core.cases
            SET version = version + 1
           FROM marker
          WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
        [stack.ids.tenantA, caseId],
      ),
    ).rejects.toThrow(/conflict/);
    await expect(
      stack.ownerQuery(
        `UPDATE core.event_streams
            SET current_position = current_position
          WHERE tenant_id = $1::uuid AND stream_id = $2::uuid`,
        [stack.ids.tenantA, caseId],
      ),
    ).rejects.toThrow(/conflict/);
    await expect(
      stack.ownerQuery(
        `DELETE FROM core.cases
          WHERE tenant_id = $1::uuid AND case_id = $2::uuid`,
        [stack.ids.tenantA, caseId],
      ),
    ).rejects.toThrow(/conflict/);
    await commands.execute({
      name: 'coordinator.maintenance.fail',
      input: { ...claim, error: { code: 'test_complete' } },
      fence: 'projection-rebuild',
    });
  }, 60_000);
});
