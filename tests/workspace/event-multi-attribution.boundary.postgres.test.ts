import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { bindBaselineEnv, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { payloadUtf8ByteLength } from '../../packages/contracts/src/index.ts';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { appendEventAttributed, beginRequest } from '../../packages/database/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ACTOR,
  CANARY,
  OTHER_OBJECT,
  OBJECT_A,
  OTHER_STREAM,
  OTHER_STREAM_KEY,
  STREAM_A,
  STREAM_B,
  STREAM_KEY_A,
  TENANT,
  apiClient,
  baseAppendInput,
  counts,
  env,
  membership,
  paths,
  port,
  repoRoot,
  seedFixtures,
  withRequest,
} from './event-multi-attribution.helpers.ts';

describe('event multi-attribution append boundaries', () => {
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

  it('rejects cross-tenant object links', async () => {
    const before = await counts();
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            objectLinks: [{ objectId: OTHER_OBJECT, roleName: 'subject' }],
            idempotencyKey: 'cross-object',
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);
    expect(await counts()).toEqual(before);
  }, 60_000);

  it('rejects cross-tenant stream memberships', async () => {
    const before = await counts();
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            streamMemberships: [membership(OTHER_STREAM, OTHER_STREAM_KEY)],
            idempotencyKey: 'cross-stream',
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);
    expect(await counts()).toEqual(before);
  }, 60_000);

  it('rejects stream key mismatches and duplicate stream ids or keys', async () => {
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            streamMemberships: [membership(STREAM_A, 'wrong:key')],
            idempotencyKey: 'stream-key-mismatch',
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            streamMemberships: [
              membership(STREAM_A, STREAM_KEY_A),
              membership(STREAM_A, STREAM_KEY_A),
            ],
            idempotencyKey: 'dup-stream-id',
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            streamMemberships: [
              membership(STREAM_A, STREAM_KEY_A),
              membership(STREAM_B, STREAM_KEY_A),
            ],
            idempotencyKey: 'dup-stream-key',
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);
  }, 60_000);

  it('rejects non-object payloads and null classification', async () => {
    await expect(
      withRequest(async (client) => {
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb,
             $8, $9, $10, $11, NULL, $12, NULL, NULL, NULL
           )`,
          [
            TENANT,
            randomUUID(),
            'object.created',
            1,
            JSON.stringify('scalar'),
            JSON.stringify([{ objectId: OBJECT_A, roleName: 'subject' }]),
            JSON.stringify([membership(STREAM_A, STREAM_KEY_A)]),
            'internal',
            1,
            1,
            1,
            'scalar-payload',
          ],
        );
      }),
    ).rejects.toThrow(/validation_failed/);
    await expect(
      withRequest(async (client) => {
        await client.query(
          `SELECT core.append_event_attributed(
             $1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb,
             NULL, $8, $9, $10, NULL, $11, NULL, NULL, NULL
           )`,
          [
            TENANT,
            randomUUID(),
            'object.created',
            1,
            JSON.stringify({ marker: 'null-class' }),
            JSON.stringify([{ objectId: OBJECT_A, roleName: 'subject' }]),
            JSON.stringify([membership(STREAM_A, STREAM_KEY_A)]),
            1,
            1,
            1,
            'null-classification',
          ],
        );
      }),
    ).rejects.toThrow(/validation_failed/);
  }, 60_000);

  it('rejects forbidden nested payload keys and aggregate payload bounds', async () => {
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            payload: { outer: { secret: 'nope' } },
            idempotencyKey: 'forbidden-nested',
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);
    let payload: Record<string, string> = { marker: 'x' };
    while (payloadUtf8ByteLength(payload) <= 65_536) {
      payload = { ...payload, [`field${Object.keys(payload).length}`]: '0123456789'.repeat(400) };
    }
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({ payload, idempotencyKey: 'payload-too-large' }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);
  }, 60_000);

  it('rejects blank identity keys and semantic replay conflicts', async () => {
    await expect(
      withRequest((client) =>
        appendEventAttributed(client, baseAppendInput({ idempotencyKey: '   ' })),
      ),
    ).rejects.toThrow(/validation_failed/);
    await expect(
      withRequest((client) =>
        appendEventAttributed(client, baseAppendInput({ sourceIdentity: '   ' })),
      ),
    ).rejects.toThrow(/validation_failed/);
    await withRequest((client) =>
      appendEventAttributed(
        client,
        baseAppendInput({ payload: { marker: 'same' }, idempotencyKey: 'semantic-a' }),
      ),
    );
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({ payload: { marker: 'different' }, idempotencyKey: 'semantic-a' }),
        ),
      ),
    ).rejects.toThrow(/idempotency_conflict/);
  }, 60_000);

  it('converges concurrent same-source appends to one original event', async () => {
    const clientA = apiClient();
    const clientB = apiClient();
    await clientA.connect();
    await clientB.connect();
    try {
      const run = async (client: pg.Client, key: string) => {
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
          baseAppendInput({
            eventId: randomUUID(),
            payload: { marker: 'same-source' },
            idempotencyKey: key,
            sourceIdentity: 'src:converge',
          }),
        );
        return { client, result };
      };
      const pendingA = run(clientA, 'conv-a').then((value) => ({ ...value, tag: 'a' as const }));
      const pendingB = run(clientB, 'conv-b').then((value) => ({ ...value, tag: 'b' as const }));
      const first = await Promise.race([pendingA, pendingB]);
      await first.client.query('COMMIT');
      const second = first.tag === 'a' ? await pendingB : await pendingA;
      await second.client.query('COMMIT');
      expect(first.result.eventId).toBe(second.result.eventId);
      expect(first.result.recordHash).toBe(second.result.recordHash);
      expect([first.result.replayed, second.result.replayed].sort()).toEqual([false, true]);
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
  }, 60_000);

  it('fail-closed when replaying against a legacy row without fingerprint', async () => {
    const legacyId = randomUUID();
    await composeQuery(
      `INSERT INTO core.events (
         tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
         occurred_at, accepted_at, correlation_id, payload, record_hash, idempotency_key,
         classification, classification_registry_version, retention_registry_version,
         retention_profile_version
       ) VALUES (
         '${TENANT}', '${legacyId}', 'object.created', 1, '${ACTOR}', '${ACTOR}',
         clock_timestamp(), clock_timestamp(), '${randomUUID()}', '{}'::jsonb,
         decode(repeat('00', 32), 'hex'), 'legacy-no-fp',
         'internal', 1, 1, 1
       );`,
      { paths, env },
    );
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({ idempotencyKey: 'legacy-no-fp', payload: { marker: 'legacy' } }),
        ),
      ),
    ).rejects.toThrow(/idempotency_conflict/);
  }, 60_000);
});
