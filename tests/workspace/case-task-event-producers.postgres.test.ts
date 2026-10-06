import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { bindBaselineEnv, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ACTOR,
  CANARY,
  INTERNAL_ATTRIBUTION_HELPERS,
  MEMBER,
  PRODUCER_FUNCTIONS,
  PUBLIC_TENANT_COMMANDS,
  TENANT,
  addTaskDependency,
  apiClient,
  createCase,
  createTask,
  createWait,
  env,
  latestEventId,
  objectLinks,
  ownerExpireDueWaits,
  paths,
  port,
  producerBodyMatches,
  producerUsesLegacyAppend,
  queryCounts,
  repoRoot,
  requestHash,
  roleCanExecuteFunction,
  seedTenantFixtures,
  sqlRows,
  sqlScalar,
  streamPositions,
  transitionTask,
  withRequest,
} from './case-task-event-producers.helpers.ts';

describe('case and task attributed event producers', () => {
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(env);
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
      await runCoreMigrations(
        repoRoot,
        {
          host: '127.0.0.1',
          port,
          user: 'agentdb_migrator',
          password: CANARY,
          database: 'agentdb',
        },
        { mode: 'up' },
      );
    }
    await seedTenantFixtures();
  }, 240_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('replaces legacy append_event in all fifteen producer bodies', async () => {
    for (const name of PRODUCER_FUNCTIONS) {
      expect(await producerUsesLegacyAppend(name)).toBe(false);
    }
  }, 60_000);

  it('places one task transition on tenant, case, and task streams with links', async () => {
    const caseId = randomUUID();
    const taskId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'attr-case');
      await createTask(client, taskId, caseId, 'attr-task');
      await transitionTask(client, taskId, 1, 'in_progress', 'attr-task-tr');
    });
    const eventId = await latestEventId('task.transitioned');
    const streams = await streamPositions(TENANT, eventId);
    expect(streams).toHaveLength(3);
    expect(streams.map((s) => s.streamKey).sort()).toEqual(
      [`case:${caseId}`, `task:${taskId}`, 'tenant-audit'].sort(),
    );
    const dup = await sqlRows<{ n: number }>(
      `SELECT count(*)::int AS n FROM core.event_stream_entries
        WHERE tenant_id = $1::uuid AND event_id = $2::uuid`,
      [TENANT, eventId],
    );
    expect(dup[0]?.n).toBe(3);
    const links = await objectLinks(eventId);
    expect(links).toEqual([
      { objectId: caseId, roleName: 'context' },
      { objectId: taskId, roleName: 'subject' },
    ]);
  }, 60_000);

  it('places case-only events on tenant and case streams only', async () => {
    const caseId = randomUUID();
    const attentionId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'case-only');
      await runAttention(client, attentionId, caseId, 'needs review', 'case-attn');
    });
    const eventId = await latestEventId('attention.requested');
    const streams = await streamPositions(TENANT, eventId);
    expect(streams).toHaveLength(2);
    expect(streams.map((s) => s.streamKey).sort()).toEqual(
      [`case:${caseId}`, 'tenant-audit'].sort(),
    );
    const links = await objectLinks(eventId);
    expect(links).toEqual([{ objectId: caseId, roleName: 'subject' }]);
    const objectCount = await sqlRows<{ n: number }>(
      `SELECT count(*)::int AS n FROM core.event_objects WHERE event_id = $1::uuid`,
      [eventId],
    );
    expect(objectCount[0]?.n).toBe(1);
  }, 60_000);

  it('attributes waits with and without task context', async () => {
    const caseId = randomUUID();
    const taskId = randomUUID();
    const waitCase = randomUUID();
    const waitTask = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'wait-case');
      await createTask(client, taskId, caseId, 'wait-task');
      await transitionTask(client, taskId, 1, 'in_progress', 'wait-task-ip');
      await createWait(client, waitCase, caseId, null, 'wait-no-task', '2099-01-01T00:00:00.000Z');
      await createWait(
        client,
        waitTask,
        caseId,
        taskId,
        'wait-with-task',
        '2099-06-01T00:00:00.000Z',
      );
    });
    const caseWaitEvent = await latestEventId(
      'wait.created',
      `payload ->> 'waitId' = '${waitCase}'`,
    );
    const taskWaitEvent = await latestEventId(
      'wait.created',
      `payload ->> 'waitId' = '${waitTask}'`,
    );
    expect(await streamPositions(TENANT, caseWaitEvent)).toHaveLength(2);
    expect(await objectLinks(caseWaitEvent)).toEqual([{ objectId: caseId, roleName: 'subject' }]);
    expect(await streamPositions(TENANT, taskWaitEvent)).toHaveLength(3);
    expect(await objectLinks(taskWaitEvent)).toEqual([
      { objectId: caseId, roleName: 'context' },
      { objectId: taskId, roleName: 'subject' },
    ]);
  }, 60_000);

  it('keeps participant and attention identities payload-only', async () => {
    const caseId = randomUUID();
    const participantId = randomUUID();
    const attentionId = randomUUID();
    let addResult: Record<string, unknown> = {};
    let removeResult: Record<string, unknown> = {};
    await withRequest(async (client) => {
      await createCase(client, caseId, 'payload-only');
      const added = await runParticipantAdd(
        client,
        participantId,
        caseId,
        MEMBER,
        'member',
        'part-add',
      );
      addResult =
        (added.rows[0] as { cmd_mutate_participant?: Record<string, unknown> })
          ?.cmd_mutate_participant ?? {};
      const removed = await runParticipantRemove(client, caseId, MEMBER, 'part-remove');
      removeResult =
        (removed.rows[0] as { cmd_mutate_participant?: Record<string, unknown> })
          ?.cmd_mutate_participant ?? {};
      await runAttention(client, attentionId, caseId, 'review', 'attn-req');
    });
    expect(addResult['participantId']).toBe(participantId);
    expect(removeResult['participantId']).toBe(participantId);
    expect(removeResult['removed']).toBe(true);
    const addEvent = await latestEventId(
      'case.participant.added',
      `payload ->> 'participantId' = '${participantId}'`,
    );
    const removeEvent = await latestEventId(
      'case.participant.removed',
      `payload ->> 'participantId' = '${participantId}'`,
    );
    const attnEvent = await latestEventId('attention.requested');
    for (const eventId of [addEvent, removeEvent, attnEvent]) {
      expect(await objectLinks(eventId)).toEqual([{ objectId: caseId, roleName: 'subject' }]);
    }
    const addPayload = await sqlScalar<string>(
      `SELECT payload::text FROM core.events WHERE event_id = $1::uuid`,
      [addEvent],
    );
    const removePayload = await sqlScalar<string>(
      `SELECT payload::text FROM core.events WHERE event_id = $1::uuid`,
      [removeEvent],
    );
    expect(addPayload).toContain(participantId);
    expect(removePayload).toContain(participantId);
    const attnPayload = await sqlScalar<string>(
      `SELECT payload::text FROM core.events WHERE event_id = $1::uuid`,
      [attnEvent],
    );
    expect(attnPayload).toContain(attentionId);
  }, 60_000);

  it('attributes task dependency on both task streams with three object links', async () => {
    const caseId = randomUUID();
    const predId = randomUUID();
    const succId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'dep-case');
      await createTask(client, predId, caseId, 'dep-pred', 'Predecessor');
      await createTask(client, succId, caseId, 'dep-succ', 'Successor');
      await addTaskDependency(client, randomUUID(), succId, predId, 'dep-add');
    });
    const eventId = await latestEventId('task.dependency.added');
    const streams = await streamPositions(TENANT, eventId);
    expect(streams).toHaveLength(4);
    expect(streams.map((s) => s.streamKey).sort()).toEqual(
      [`case:${caseId}`, `task:${predId}`, `task:${succId}`, 'tenant-audit'].sort(),
    );
    const succPos = streams.find((s) => s.streamKey === `task:${succId}`)?.position;
    const predPos = streams.find((s) => s.streamKey === `task:${predId}`)?.position;
    expect(succPos).toBeDefined();
    expect(predPos).toBeDefined();
    expect(
      await sqlRows<{ event_id: string }>(
        `SELECT event_id::text FROM core.event_stream_entries
        WHERE tenant_id = $1::uuid AND stream_id = $2::uuid AND position = $3`,
        [TENANT, succId, succPos],
      ),
    ).toEqual([{ event_id: eventId }]);
    expect(
      await sqlRows<{ event_id: string }>(
        `SELECT event_id::text FROM core.event_stream_entries
        WHERE tenant_id = $1::uuid AND stream_id = $2::uuid AND position = $3`,
        [TENANT, predId, predPos],
      ),
    ).toEqual([{ event_id: eventId }]);
    expect(await objectLinks(eventId)).toEqual([
      { objectId: caseId, roleName: 'context' },
      { objectId: predId, roleName: 'predecessor' },
      { objectId: succId, roleName: 'subject' },
    ]);
  }, 60_000);

  it('rejects self task dependency before emitting dependency events', async () => {
    const caseId = randomUUID();
    const taskId = randomUUID();
    const depBefore = await sqlRows<{ n: number }>(
      `SELECT count(*)::int AS n FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'task.dependency.added'`,
      [TENANT],
    );
    await expect(
      withRequest(async (client) => {
        await createCase(client, caseId, 'self-dep-case');
        await createTask(client, taskId, caseId, 'self-dep-task');
        await addTaskDependency(client, randomUUID(), taskId, taskId, 'self-dep');
      }),
    ).rejects.toThrow(/validation_failed/);
    const depAfter = await sqlRows<{ n: number }>(
      `SELECT count(*)::int AS n FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'task.dependency.added'`,
      [TENANT],
    );
    expect(depAfter[0]?.n ?? 0).toBe(depBefore[0]?.n ?? 0);
  }, 60_000);

  it('locks case before expiring due waits', async () => {
    expect(
      await producerBodyMatches('expire_due_waits', /lock_case\(p_case_id\)[\s\S]*FOR UPDATE/),
    ).toBe(true);
  }, 60_000);

  it('denies runtime execute on internal attribution helpers', async () => {
    for (const helper of INTERNAL_ATTRIBUTION_HELPERS) {
      expect(await roleCanExecuteFunction('PUBLIC', helper)).toBe(false);
      expect(await roleCanExecuteFunction('agentdb_api', helper)).toBe(false);
      expect(await roleCanExecuteFunction('agentdb_coordinator', helper)).toBe(false);
    }
  }, 60_000);

  it('retains runtime execute grants on representative tenant commands', async () => {
    for (const command of PUBLIC_TENANT_COMMANDS) {
      expect(await roleCanExecuteFunction('agentdb_api', command)).toBe(true);
      expect(await roleCanExecuteFunction('agentdb_coordinator', command)).toBe(true);
    }
    expect(await roleCanExecuteFunction('agentdb_api', 'expire_due_waits')).toBe(true);
    expect(await roleCanExecuteFunction('agentdb_coordinator', 'expire_due_waits')).toBe(true);
  }, 60_000);

  it('replays idempotent append without advancing stream positions', async () => {
    const caseId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'replay-case');
    });
    const before = await composeQuery(
      `SELECT current_position::int FROM core.event_streams
        WHERE stream_id = '${caseId}';`,
      { paths, env },
    );
    const posBefore = Number(before.stdout.match(/\b(\d+)\b/)?.[1] ?? 0);
    await withRequest(async (client) => {
      await createCase(client, caseId, 'replay-case');
    });
    const after = await composeQuery(
      `SELECT current_position::int FROM core.event_streams
        WHERE stream_id = '${caseId}';`,
      { paths, env },
    );
    expect(Number(after.stdout.match(/\b(\d+)\b/)?.[1] ?? 0)).toBe(posBefore);
  }, 60_000);

  it('fails semantic replay conflicts at the attributed append layer', async () => {
    const caseId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'semantic-a');
    });
    await expect(
      withRequest(async (client) => {
        const audit = await client.query<{ stream_id: string }>(
          `SELECT stream_id::text FROM core.event_streams
            WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
          [TENANT],
        );
        const auditId = audit.rows[0]?.stream_id;
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb,
             $8, $9, $10, $11, NULL, $12, NULL, NULL, NULL
           )`,
          [
            TENANT,
            randomUUID(),
            'case.created',
            1,
            JSON.stringify({ caseId, title: 'different' }),
            JSON.stringify([{ objectId: caseId, roleName: 'subject' }]),
            JSON.stringify([
              { streamId: auditId, streamKey: 'tenant-audit' },
              { streamId: caseId, streamKey: `case:${caseId}` },
            ]),
            'internal',
            1,
            1,
            1,
            'semantic-a',
          ],
        );
      }),
    ).rejects.toThrow(/idempotency_conflict/);
  }, 60_000);

  it('emits distinct timer.fired and wait.expired facts with stable source identities', async () => {
    const caseId = randomUUID();
    const waitId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'expire-case');
      await createWait(client, waitId, caseId, null, 'expire-wait', '2000-01-01T00:00:00.000Z');
    });
    await ownerExpireDueWaits(caseId);
    const timerRows = await sqlRows<{ event_id: string; source_identity: string }>(
      `SELECT event_id::text, source_identity FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'timer.fired'
          AND payload ->> 'waitId' = $2`,
      [TENANT, waitId],
    );
    const expiredRows = await sqlRows<{ event_id: string; source_identity: string }>(
      `SELECT event_id::text, source_identity FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'wait.expired'
          AND payload ->> 'waitId' = $2`,
      [TENANT, waitId],
    );
    expect(timerRows).toHaveLength(1);
    expect(expiredRows).toHaveLength(1);
    expect(timerRows[0]?.event_id).not.toBe(expiredRows[0]?.event_id);
    expect(timerRows[0]?.source_identity).toBe(`case-task:timer.fired:${waitId}`);
    expect(expiredRows[0]?.source_identity).toBe(`case-task:wait.expired:${waitId}`);
  }, 60_000);

  it('rolls back without partial event rows on attributed append failpoint', async () => {
    const before = await queryCounts();
    const caseId = randomUUID();
    await expect(
      withRequest(
        async (client) => {
          await createCase(client, caseId, 'rollback-case');
        },
        { failpoint: 'after_attributed_event_insert' },
      ),
    ).rejects.toThrow();
    expect(await queryCounts()).toEqual(before);
    const caseRow = await composeQuery(
      `SELECT count(*)::int AS n FROM core.cases WHERE case_id = '${caseId}';`,
      { paths, env },
    );
    expect(caseRow.stdout).toMatch(/\b0\b/);
  }, 60_000);

  it('avoids deadlock for concurrent reversed case and task transitions', async () => {
    const caseId = randomUUID();
    const taskId = randomUUID();
    await withRequest(async (client) => {
      await createCase(client, caseId, 'deadlock-case');
      await createTask(client, taskId, caseId, 'deadlock-task');
    });
    const clientA = apiClient();
    const clientB = apiClient();
    await clientA.connect();
    await clientB.connect();
    try {
      const runCase = async (client: pg.Client) => {
        await client.query('BEGIN');
        await beginRequest(client, {
          scope: 'tenant',
          tenantId: TENANT,
          principalId: ACTOR,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        });
        await client.query(`SELECT core.cmd_transition_case($1::uuid, 1, 'waiting', $2, $3)`, [
          caseId,
          'deadlock-case-tr',
          requestHash('deadlock-case-tr'),
        ]);
        return { client, tag: 'case' as const };
      };
      const runTask = async (client: pg.Client) => {
        await client.query('BEGIN');
        await beginRequest(client, {
          scope: 'tenant',
          tenantId: TENANT,
          principalId: ACTOR,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        });
        await client.query(`SELECT core.cmd_transition_task($1::uuid, 1, 'in_progress', $2, $3)`, [
          taskId,
          'deadlock-task-tr',
          requestHash('deadlock-task-tr'),
        ]);
        return { client, tag: 'task' as const };
      };
      const pendingA = runCase(clientA);
      const pendingB = runTask(clientB);
      const first = await Promise.race([pendingA, pendingB]);
      await first.client.query('COMMIT');
      const second = first.tag === 'case' ? await pendingB : await pendingA;
      await second.client.query('COMMIT');
      const taskRow = await composeQuery(
        `SELECT lifecycle FROM core.tasks WHERE task_id = '${taskId}';`,
        { paths, env },
      );
      expect(taskRow.stdout).toContain('in_progress');
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
  }, 60_000);
});

async function runParticipantAdd(
  client: pg.Client,
  participantId: string,
  caseId: string,
  principalId: string,
  role: string,
  key: string,
) {
  return client.query(
    `SELECT core.cmd_mutate_participant($1::uuid, $2::uuid, $3::uuid, $4, false, $5, $6)`,
    [participantId, caseId, principalId, role, key, requestHash(key)],
  );
}

async function runParticipantRemove(
  client: pg.Client,
  caseId: string,
  principalId: string,
  key: string,
) {
  return client.query(
    `SELECT core.cmd_mutate_participant($1::uuid, $2::uuid, $3::uuid, NULL, true, $4, $5)`,
    [randomUUID(), caseId, principalId, key, requestHash(key)],
  );
}

async function runAttention(
  client: pg.Client,
  attentionId: string,
  caseId: string,
  reason: string,
  key: string,
) {
  await client.query(`SELECT core.cmd_request_attention($1::uuid, $2::uuid, $3, $4, $5)`, [
    attentionId,
    caseId,
    reason,
    key,
    requestHash(key),
  ]);
}
