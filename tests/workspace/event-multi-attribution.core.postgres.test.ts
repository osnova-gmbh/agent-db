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
import {
  GOLDEN_EVENT_RECORD,
  GOLDEN_STREAM_ID,
  eventRecordHash,
} from '../../packages/contracts/src/index.ts';
import { appendEventAttributed, beginRequest } from '../../packages/database/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ACTOR,
  CANARY,
  OBJECT_A,
  OBJECT_B,
  STREAM_A,
  STREAM_B,
  STREAM_KEY_A,
  STREAM_KEY_B,
  TENANT,
  WORKSPACE,
  apiClient,
  baseAppendInput,
  counts,
  env,
  eventCommitments,
  membership,
  paths,
  port,
  repoRoot,
  seedFixtures,
  withRequest,
} from './event-multi-attribution.helpers.ts';

const GOLDEN_TS = '2026-01-02T03:04:05.006Z';

describe('event multi-attribution append core', () => {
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
    await seedFixtures();
  }, 180_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('appends one event with multiple object links and stream positions atomically', async () => {
    const before = await counts();
    const eventId = randomUUID();
    const result = await withRequest((client) =>
      appendEventAttributed(client, {
        ...baseAppendInput({
          eventId,
          payload: { typeKey: 'case', caseId: OBJECT_A },
          objectLinks: [
            { objectId: OBJECT_A, roleName: 'subject' },
            { objectId: OBJECT_B, roleName: 'related' },
          ],
          streamMemberships: [
            membership(STREAM_A, STREAM_KEY_A),
            membership(STREAM_B, STREAM_KEY_B),
          ],
          idempotencyKey: 'multi-1',
        }),
      }),
    );
    expect(result.replayed).toBe(false);
    expect(result.recordHash).toMatch(/^[0-9a-f]{64}$/);
    const after = await counts();
    expect(after.events - before.events).toBe(1);
    expect(after.links - before.links).toBe(2);
    expect(after.positions - before.positions).toBe(2);
    const commitments = await composeQuery(
      `SELECT classification, classification_registry_version FROM core.events WHERE event_id = '${eventId}';`,
      { paths, env },
    );
    expect(commitments.stdout).toMatch(/internal/);
    expect(commitments.stdout).toMatch(/\b1\b/);
  }, 60_000);

  it('replays idempotency and source identity without duplicate rows', async () => {
    const first = await withRequest((client) =>
      appendEventAttributed(
        client,
        baseAppendInput({
          payload: { marker: 'idem' },
          idempotencyKey: 'idem-replay',
          sourceIdentity: 'src:idem-replay',
        }),
      ),
    );
    const before = await counts();
    const second = await withRequest((client) =>
      appendEventAttributed(
        client,
        baseAppendInput({
          eventId: randomUUID(),
          payload: { marker: 'idem' },
          idempotencyKey: 'idem-replay',
          sourceIdentity: 'src:idem-replay',
        }),
      ),
    );
    expect(second.replayed).toBe(true);
    expect(second.eventId).toBe(first.eventId);
    expect(second.recordHash).toBe(first.recordHash);
    expect(await counts()).toEqual(before);
  }, 60_000);

  it('replays attributed events without locking deleted object rows', async () => {
    const input = baseAppendInput({
      payload: { marker: 'replay-no-lock' },
      idempotencyKey: 'replay-after-delete',
      sourceIdentity: 'src:replay-after-delete',
    });
    const first = await withRequest((client) => appendEventAttributed(client, input));
    await composeQuery(
      `DELETE FROM core.objects WHERE tenant_id = '${TENANT}' AND object_id = '${OBJECT_A}';`,
      { paths, env },
    );
    const second = await withRequest((client) =>
      appendEventAttributed(client, { ...input, eventId: randomUUID() }),
    );
    expect(second).toMatchObject({
      replayed: true,
      eventId: first.eventId,
      recordHash: first.recordHash,
    });
    await composeQuery(
      `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${TENANT}', '${OBJECT_A}', 'case', 1, '${WORKSPACE}') ON CONFLICT DO NOTHING;`,
      { paths, env },
    );
  }, 60_000);

  it('rolls back fully when an object link is invalid', async () => {
    const before = await counts();
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            objectLinks: [{ objectId: randomUUID(), roleName: 'subject' }],
            idempotencyKey: 'bad-link',
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);
    expect(await counts()).toEqual(before);
  }, 60_000);

  it('rolls back the event row when a failpoint fires after insert', async () => {
    const before = await counts();
    await expect(
      withRequest(
        (client) =>
          appendEventAttributed(client, baseAppendInput({ idempotencyKey: 'failpoint-row' })),
        { failpoint: 'after_attributed_event_insert' },
      ),
    ).rejects.toMatchObject({ code: 'internal_error', retryable: false });
    expect(await counts()).toEqual(before);
  }, 60_000);

  it('remains deadlock-safe when concurrent callers pass reversed stream order', async () => {
    const clientA = apiClient();
    const clientB = apiClient();
    await clientA.connect();
    await clientB.connect();
    try {
      const run = async (
        client: pg.Client,
        key: string,
        streams: ReturnType<typeof membership>[],
      ) => {
        await client.query('BEGIN');
        await beginRequest(client, {
          scope: 'tenant',
          tenantId: TENANT,
          principalId: ACTOR,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        });
        const result = await appendEventAttributed(
          client,
          baseAppendInput({ idempotencyKey: key, streamMemberships: streams }),
        );
        return { client, result };
      };
      const pendingA = run(clientA, 'deadlock-a', [
        membership(STREAM_A, STREAM_KEY_A),
        membership(STREAM_B, STREAM_KEY_B),
      ]).then((value) => ({ ...value, tag: 'a' as const }));
      const pendingB = run(clientB, 'deadlock-b', [
        membership(STREAM_B, STREAM_KEY_B),
        membership(STREAM_A, STREAM_KEY_A),
      ]).then((value) => ({ ...value, tag: 'b' as const }));
      const first = await Promise.race([pendingA, pendingB]);
      await first.client.query('COMMIT');
      const second = first.tag === 'a' ? await pendingB : await pendingA;
      await second.client.query('COMMIT');
      expect(first.result.recordHash).toMatch(/^[0-9a-f]{64}$/);
      expect(second.result.recordHash).toMatch(/^[0-9a-f]{64}$/);
      expect(first.result.recordHash).not.toBe(second.result.recordHash);
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
  }, 60_000);

  it('preserves agentdb-event-v1 record hash golden vector semantics', async () => {
    const goldenTenant = GOLDEN_EVENT_RECORD.tenantId!;
    const goldenActor = GOLDEN_EVENT_RECORD.actorPrincipalId;
    const goldenCorrelation = GOLDEN_EVENT_RECORD.correlationId;
    const goldenWorkspace = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const goldenObject = '77777777-7777-4777-8777-777777777777';
    await composeQuery(
      `INSERT INTO core.principals (principal_id, kind, status, display_name)
       VALUES ('${goldenActor}', 'user', 'active', 'Golden actor')
       ON CONFLICT (principal_id) DO NOTHING;
       INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
       VALUES ('${goldenTenant}', 'golden-event', 'Golden', 'active', 1)
       ON CONFLICT (tenant_id) DO NOTHING;
       INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
       VALUES ('${goldenTenant}', '${goldenWorkspace}', 'default', 'Default', true, 'active')
       ON CONFLICT (tenant_id, workspace_id) DO NOTHING;
       INSERT INTO core.memberships (
         tenant_id, membership_id, principal_id, workspace_id, role_name, valid_from
       ) VALUES (
         '${goldenTenant}', '88888888-8888-4888-8888-888888888888', '${goldenActor}',
         '${goldenWorkspace}', 'tenant_admin', clock_timestamp()
       ) ON CONFLICT (tenant_id, membership_id) DO NOTHING;
       INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
       VALUES ('${goldenTenant}', '${goldenObject}', 'case', 1, '${goldenWorkspace}')
       ON CONFLICT (tenant_id, object_id) DO NOTHING;
       INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
       VALUES ('${goldenTenant}', '${GOLDEN_STREAM_ID}', 'golden', 0, decode(repeat('00', 32), 'hex'))
       ON CONFLICT (stream_id) DO NOTHING;`,
      { paths, env },
    );
    const result = await withRequest(
      (client) =>
        appendEventAttributed(client, {
          tenantId: goldenTenant,
          eventId: GOLDEN_EVENT_RECORD.eventId,
          typeKey: GOLDEN_EVENT_RECORD.typeKey,
          typeVersion: GOLDEN_EVENT_RECORD.typeVersion,
          payload: GOLDEN_EVENT_RECORD.payload,
          objectLinks: [{ objectId: goldenObject, roleName: 'subject' }],
          streamMemberships: [{ streamId: GOLDEN_STREAM_ID, streamKey: 'golden' }],
          ...eventCommitments(),
          idempotencyKey: GOLDEN_EVENT_RECORD.idempotencyKey ?? undefined,
          sourceIdentity: GOLDEN_EVENT_RECORD.sourceIdentity ?? undefined,
          causationId: GOLDEN_EVENT_RECORD.causationId ?? undefined,
          occurredAt: GOLDEN_TS,
        }),
      {
        tenantId: goldenTenant,
        principalId: goldenActor,
        correlationId: goldenCorrelation,
      },
    );
    const persisted = await composeQuery(
      `SELECT to_char(accepted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS accepted_at
         FROM core.events WHERE event_id = '${result.eventId}';`,
      { paths, env },
    );
    const acceptedAt = persisted.stdout.match(/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)/)?.[1];
    expect(acceptedAt).toBeTruthy();
    const expected = eventRecordHash({
      ...GOLDEN_EVENT_RECORD,
      acceptedAt: acceptedAt!,
    }).toString('hex');
    expect(result.recordHash).toBe(expected);
  }, 60_000);
});
