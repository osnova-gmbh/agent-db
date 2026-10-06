import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { bindBaselineEnv, fixtureQuery as composeQuery } from './postgres-baseline.env.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { appendEventAttributed } from '../../packages/database/src/index.ts';
import { composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  ARTIFACT_ID,
  ARTIFACT_SHA,
  CANARY,
  OTHER_TENANT,
  baseAppendInput,
  env,
  paths,
  port,
  repoRoot,
  seedArtifact,
  seedFixtures,
  withRequest,
} from './event-multi-attribution.helpers.ts';

describe('event multi-attribution payload artifact', () => {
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
    await seedArtifact();
  }, 180_000);

  afterAll(async () => {
    if (pilot) await pilot.close();
    else if (coldStarted) await composeReset({ paths, env }).catch(() => undefined);
  }, 120_000);

  it('persists payload artifact with resolved media type when omitted', async () => {
    const eventId = randomUUID();
    await withRequest((client) =>
      appendEventAttributed(
        client,
        baseAppendInput({
          eventId,
          idempotencyKey: 'artifact-omit-media',
          payloadArtifact: {
            artifactId: ARTIFACT_ID,
            sha256: ARTIFACT_SHA,
            byteLength: 12,
          },
        }),
      ),
    );
    const out = await composeQuery(
      `SELECT payload_artifact_media_type, encode(payload_artifact_sha256, 'hex') AS sha
         FROM core.events WHERE event_id = '${eventId}';`,
      { paths, env },
    );
    expect(out.stdout).toContain('application/json');
    expect(out.stdout).toContain(ARTIFACT_SHA);
  }, 60_000);

  it('accepts explicit media type matching the artifact row', async () => {
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-explicit-media',
            payloadArtifact: {
              artifactId: ARTIFACT_ID,
              sha256: ARTIFACT_SHA,
              byteLength: 12,
              mediaType: 'application/json',
            },
          }),
        ),
      ),
    ).resolves.toMatchObject({ replayed: false });
  }, 60_000);

  it('rejects artifacts without storage, bad sha hex, hash mismatch, media mismatch, tenant mismatch', async () => {
    await seedArtifact({
      artifactId: '88888888-8888-4888-8888-888888888888',
      sha256: 'c'.repeat(64),
      storageUri: null,
    });
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-no-storage',
            payloadArtifact: {
              artifactId: '88888888-8888-4888-8888-888888888888',
              sha256: 'c'.repeat(64),
              byteLength: 12,
            },
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);

    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-bad-sha',
            payloadArtifact: {
              artifactId: ARTIFACT_ID,
              sha256: 'not-hex',
              byteLength: 12,
            },
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);

    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-hash-mismatch',
            payloadArtifact: {
              artifactId: ARTIFACT_ID,
              sha256: 'b'.repeat(64),
              byteLength: 12,
            },
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);

    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-media-mismatch',
            payloadArtifact: {
              artifactId: ARTIFACT_ID,
              sha256: ARTIFACT_SHA,
              byteLength: 12,
              mediaType: 'text/plain',
            },
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);

    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-blank-media',
            payloadArtifact: {
              artifactId: ARTIFACT_ID,
              sha256: ARTIFACT_SHA,
              byteLength: 12,
              mediaType: '   ',
            },
          }),
        ),
      ),
    ).rejects.toThrow(/validation_failed/);

    await seedArtifact({
      tenantId: OTHER_TENANT,
      artifactId: '99999999-9999-4999-8999-999999999999',
    });
    await expect(
      withRequest((client) =>
        appendEventAttributed(
          client,
          baseAppendInput({
            idempotencyKey: 'artifact-tenant-mismatch',
            payloadArtifact: {
              artifactId: '99999999-9999-4999-8999-999999999999',
              sha256: ARTIFACT_SHA,
              byteLength: 12,
            },
          }),
        ),
      ),
    ).rejects.toThrow(/not_found/);
  }, 60_000);
});
