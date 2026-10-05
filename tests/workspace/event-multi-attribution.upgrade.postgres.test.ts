import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  discoverCoreMigrations,
  ensureLedger,
  loadApplied,
} from '../../packages/db-core/src/migration/index.ts';
import { appendEventAttributed, beginRequest } from '../../packages/database/src/index.ts';
import { composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ACTOR,
  CANARY,
  OBJECT_A,
  STREAM_A,
  STREAM_KEY_A,
  TENANT,
  apiClient,
  baseAppendInput,
  env,
  eventCommitments,
  membership,
  paths,
  port,
  repoRoot,
  seedFixtures,
  withRequest,
} from './event-multi-attribution.helpers.ts';

const TARGET_PRE = '000068__scheduler_security_hardening';
const SCHEMA_HEAD = '000167__invoice_database_governance_release';

async function migrateUpTo(targetIdentity: string) {
  const config = {
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  };
  const lock = await acquireCoreMigrationLock(config);
  try {
    await ensureLedger(lock.client);
    const discovered = discoverCoreMigrations(repoRoot);
    const targetIdx = discovered.findIndex((m) => m.identity === targetIdentity);
    if (targetIdx < 0) throw new Error(`missing migration ${targetIdentity}`);
    const through = discovered.slice(0, targetIdx + 1);
    const applied = await loadApplied(lock.client);
    for (let i = 0; i < applied.length; i += 1) {
      const have = applied[i];
      const want = through[i];
      if (!have || !want || have.identity !== want.identity) {
        throw new Error(`applied prefix diverged at ${have?.identity ?? 'missing'}`);
      }
    }
    await applyPending(lock.client, through.slice(applied.length));
  } finally {
    await lock.release();
  }
}

async function legacyAppendEvent(idempotencyKey: string) {
  const eventId = randomUUID();
  const client = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'agentdb_migrator',
    password: CANARY,
    database: 'agentdb',
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE agentdb_owner');
    await client.query(
      `SELECT core.begin_request($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, NULL)`,
      ['tenant', TENANT, ACTOR, randomUUID(), randomUUID()],
    );
    const result = await client.query<{ h: string }>(
      `SELECT encode(
         core.append_event(
           $1::uuid, $2::uuid, $3, $4::jsonb, $5::uuid, $6, $7::uuid, $8, $9, $10::uuid
         ), 'hex'
       ) AS h`,
      [
        TENANT,
        eventId,
        'object.created',
        { legacyPost: true },
        OBJECT_A,
        'subject',
        STREAM_A,
        idempotencyKey,
        null,
        null,
      ],
    );
    await client.query('COMMIT');
    return { eventId, hash: result.rows[0]?.h ?? '' };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

describe('event multi-attribution populated upgrade', () => {
  beforeAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
    await composeUp({ paths, env });
    for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
    for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
    await composeQuery('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;', { paths, env });
    await migrateUpTo(TARGET_PRE);
    await seedFixtures();
    await composeQuery(
      `INSERT INTO core.events (
         tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
         occurred_at, accepted_at, correlation_id, payload, record_hash, idempotency_key, source_identity
       ) VALUES
         ('${TENANT}', '${randomUUID()}', 'object.created', 1, '${ACTOR}', '${ACTOR}',
          clock_timestamp(), clock_timestamp(), '${randomUUID()}', '{"legacy":"a"}'::jsonb,
          decode(repeat('11', 32), 'hex'), 'legacy-pre-a', 'src:dup-legacy-pre-069'),
         ('${TENANT}', '${randomUUID()}', 'object.created', 1, '${ACTOR}', '${ACTOR}',
          clock_timestamp(), clock_timestamp(), '${randomUUID()}', '{"legacy":"b"}'::jsonb,
          decode(repeat('22', 32), 'hex'), 'legacy-pre-b', 'src:dup-legacy-pre-069');
       INSERT INTO core.event_objects (tenant_id, event_id, object_id, role_name)
       SELECT '${TENANT}', event_id, '${OBJECT_A}', 'a' || repeat('b', 63)
         FROM core.events WHERE idempotency_key = 'legacy-pre-a';`,
      { paths, env: { ...process.env, ...env } },
    );
    await runCoreMigrations(
      repoRoot,
      { host: '127.0.0.1', port, user: 'agentdb_migrator', password: CANARY, database: 'agentdb' },
      { mode: 'up' },
    );
  }, 240_000);

  afterAll(async () => {
    await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('applies through 000069 over populated data with duplicate legacy source identities', async () => {
    const schema = await composeQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      { paths, env },
    );
    expect(schema.stdout).toContain(SCHEMA_HEAD);
    const legacy = await composeQuery(
      `SELECT count(*)::int AS n FROM core.events
        WHERE source_identity = 'src:dup-legacy-pre-069';`,
      { paths, env },
    );
    expect(legacy.stdout).toMatch(/\b2\b/);
    const legacyRole = await composeQuery(
      `SELECT char_length(role_name)::int AS role_len FROM core.event_objects
        WHERE event_id = (SELECT event_id FROM core.events WHERE idempotency_key = 'legacy-pre-a');`,
      { paths, env },
    );
    expect(legacyRole.stdout).toMatch(/\b64\b/);
  }, 60_000);

  it('keeps legacy core.append_event usable with default commitment columns', async () => {
    const legacy = await legacyAppendEvent('legacy-post-069');
    expect(legacy.hash).toMatch(/^[0-9a-f]{64}$/);
    const row = await composeQuery(
      `SELECT classification, classification_registry_version, retention_registry_version,
              retention_profile_version, append_fingerprint IS NULL AS legacy_fp
         FROM core.events WHERE event_id = '${legacy.eventId}';`,
      { paths, env },
    );
    expect(row.stdout).toContain('internal');
    expect(row.stdout).toContain('t');
  }, 60_000);

  it('still appends attributed events after upgrade', async () => {
    const result = await withRequest((client) =>
      appendEventAttributed(
        client,
        baseAppendInput({
          idempotencyKey: 'post-upgrade-attributed',
          streamMemberships: [membership(STREAM_A, STREAM_KEY_A)],
          ...eventCommitments(),
        }),
      ),
    );
    expect(result.replayed).toBe(false);
    expect(result.recordHash).toMatch(/^[0-9a-f]{64}$/);
  }, 60_000);

  it('preserves advisory-lock replay convergence after lock reordering', async () => {
    const clientA = apiClient();
    const clientB = apiClient();
    await clientA.connect();
    await clientB.connect();
    try {
      const run = async (client: typeof clientA, key: string) => {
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
            payload: { marker: 'upgrade-replay' },
            idempotencyKey: key,
            sourceIdentity: 'src:upgrade-replay',
          }),
        );
        return { client, result };
      };
      const pendingA = run(clientA, 'upgrade-replay-a').then((value) => ({
        ...value,
        tag: 'a' as const,
      }));
      const pendingB = run(clientB, 'upgrade-replay-b').then((value) => ({
        ...value,
        tag: 'b' as const,
      }));
      const first = await Promise.race([pendingA, pendingB]);
      await first.client.query('COMMIT');
      const second = first.tag === 'a' ? await pendingB : await pendingA;
      await second.client.query('COMMIT');
      expect(first.result.eventId).toBe(second.result.eventId);
      expect([first.result.replayed, second.result.replayed].sort()).toEqual([false, true]);
    } finally {
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
    }
  }, 60_000);
});
