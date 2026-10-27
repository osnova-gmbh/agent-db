import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { EXEC_SHA, MANIFEST_SHA, platformHeaders } from './publication-stack.helpers.ts';

const digest = (): string => createHash('sha256').update(randomUUID()).digest('hex');

describe('global publication artifact reuse', () => {
  let stack: QueryWaitStack;
  let publisherId: string;

  beforeAll(async () => {
    stack = await startQueryWaitStack({
      project: `publication-reuse-${randomUUID().slice(0, 8)}`,
      port: await freeResourcePort(),
      adminPort: await freeResourcePort(),
    });
    const publisher = await stack.post(
      '/v1/admin/publishers',
      { slug: 'artifact-reuse', displayName: 'Artifact reuse' },
      platformHeaders(randomUUID()),
    );
    expect(publisher.status).toBe(201);
    publisherId = String(publisher.body['publisherId']);
  }, 600_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function definition(): Promise<string> {
    const result = await stack.post(
      '/v1/admin/agent-definitions',
      { publisherId, stableKey: `reuse-${randomUUID()}`, displayName: 'Recovery' },
      platformHeaders(randomUUID()),
    );
    expect(result.status).toBe(201);
    return String(result.body['definitionId']);
  }

  async function publish(
    definitionId: string,
    executableSha256 = EXEC_SHA,
    manifestSha256 = MANIFEST_SHA,
    key = randomUUID(),
  ): ReturnType<QueryWaitStack['post']> {
    return stack.post(
      `/v1/admin/agent-definitions/${definitionId}/versions`,
      { versionLabel: '1.0.0', executableSha256, manifestSha256 },
      platformHeaders(key),
    );
  }

  async function artifacts(
    executable: string,
    manifest: string,
  ): Promise<Record<string, unknown>[]> {
    return (
      await stack.ownerQuery(
        `SELECT * FROM core.artifacts WHERE tenant_id IS NULL
      AND sha256 IN (decode($1,'hex'),decode($2,'hex')) ORDER BY media_type`,
        [executable, manifest],
      )
    ).rows;
  }

  it('reuses existing IDs without changing metadata and preserves idempotency', async () => {
    const before = await artifacts(EXEC_SHA, MANIFEST_SHA);
    expect(before).toHaveLength(2);
    const id = await definition();
    const key = randomUUID();
    const result = await publish(id, EXEC_SHA, MANIFEST_SHA, key);
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    const version = await stack.ownerQuery(
      `SELECT executable_artifact_id,manifest_artifact_id
      FROM core.agent_versions WHERE version_id=$1`,
      [result.body['versionId']],
    );
    expect(version.rows[0]).toEqual({
      executable_artifact_id: before.find((a) => a['media_type'] === 'application/octet-stream')?.[
        'artifact_id'
      ],
      manifest_artifact_id: before.find((a) => a['media_type'] === 'application/json')?.[
        'artifact_id'
      ],
    });
    expect((await publish(id, EXEC_SHA, MANIFEST_SHA, key)).body).toEqual(result.body);
    expect((await publish(id, digest(), MANIFEST_SHA, key)).status).toBe(409);
    expect(await artifacts(EXEC_SHA, MANIFEST_SHA)).toEqual(before);
  });

  it('concurrent definitions sharing fresh hashes commit one artifact per digest', async () => {
    const ids = await Promise.all([definition(), definition()]);
    const executable = digest(),
      manifest = digest();
    const results = await Promise.all(ids.map((id) => publish(id, executable, manifest)));
    expect(results.map((result) => result.status)).toEqual([201, 201]);
    expect(await artifacts(executable, manifest)).toHaveLength(2);
    const versions = await stack.ownerQuery(
      `SELECT executable_artifact_id,manifest_artifact_id
      FROM core.agent_versions WHERE version_id=ANY($1::uuid[])`,
      [results.map((result) => result.body['versionId'])],
    );
    expect(versions.rows).toHaveLength(2);
    expect(versions.rows[0]).toEqual(versions.rows[1]);
  });

  it('reuses a shared manifest while registering a different executable', async () => {
    const before = await artifacts(EXEC_SHA, MANIFEST_SHA);
    const executable = digest();
    const result = await publish(await definition(), executable, MANIFEST_SHA);
    expect(result.status).toBe(201);
    const after = await artifacts(executable, MANIFEST_SHA);
    expect(after).toHaveLength(2);
    expect(after.find((row) => row['media_type'] === 'application/json')).toEqual(
      before.find((row) => row['media_type'] === 'application/json'),
    );
  });

  it.each([
    [31, 'application/octet-stream', 'internal', null],
    [32, 'text/plain', 'internal', null],
    [32, 'application/octet-stream', 'restricted', null],
    [32, 'application/octet-stream', 'internal', 'opaque:already-stored'],
  ])(
    'rejects incompatible existing metadata without rewriting it (%s %s %s %s)',
    async (length, media, classification, storage) => {
      const executable = digest(),
        manifest = digest();
      await stack.ownerQuery(
        `INSERT INTO core.artifacts
      (tenant_id,artifact_id,sha256,byte_length,media_type,classification,storage_uri)
      VALUES(NULL,gen_random_uuid(),decode($1,'hex'),$2,$3,$4,$5)`,
        [executable, length, media, classification, storage],
      );
      const before = await artifacts(executable, manifest);
      const result = await publish(await definition(), executable, manifest);
      expect(result.status, JSON.stringify(result.body)).toBe(400);
      expect(result.body['code']).toBe('validation_failed');
      expect(await artifacts(executable, manifest)).toEqual(before);
    },
  );

  it('never adopts a tenant artifact with the same digest', async () => {
    const executable = digest(),
      manifest = digest(),
      tenantArtifact = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.artifacts
      (tenant_id,artifact_id,sha256,byte_length,media_type,classification)
      VALUES($1,$2,decode($3,'hex'),32,'application/octet-stream','internal')`,
      [stack.ids.tenantA, tenantArtifact, executable],
    );
    const result = await publish(await definition(), executable, manifest);
    expect(result.status).toBe(201);
    const globals = await artifacts(executable, manifest);
    expect(globals).toHaveLength(2);
    expect(globals.some((row) => row['artifact_id'] === tenantArtifact)).toBe(false);
  });

  it('fails closed for one digest used with contradictory executable/manifest media', async () => {
    const sha = digest();
    const result = await publish(await definition(), sha, sha);
    expect(result.status).toBe(400);
    expect(result.body['code']).toBe('validation_failed');
    expect(await artifacts(sha, sha)).toHaveLength(0);
  });

  it('keeps publication platform-only', async () => {
    const id = await definition();
    const result = await stack.post(
      `/v1/admin/agent-definitions/${id}/versions`,
      { versionLabel: '1.0.0', executableSha256: EXEC_SHA, manifestSha256: MANIFEST_SHA },
      stack.ada(randomUUID()),
    );
    expect(result.status).toBe(403);
    const versions = await stack.ownerQuery(
      'SELECT version_id FROM core.agent_versions WHERE definition_id=$1',
      [id],
    );
    expect(versions.rows).toHaveLength(0);
  });

  it('fixes the existing publication command without restarting the API', async () => {
    const original = await readFile(
      new URL('../../migrations/core/000024__publication_commands.sql', import.meta.url),
      'utf8',
    );
    const migration = await readFile(
      new URL('../../migrations/core/000196__publication_artifact_reuse.sql', import.meta.url),
      'utf8',
    );
    const oldCommand = original
      .slice(original.indexOf('CREATE FUNCTION core.cmd_create_agent_version('))
      .replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION');
    const id = await definition(),
      key = randomUUID();
    try {
      await stack.ownerQuery(oldCommand);
      const failed = await publish(id, EXEC_SHA, MANIFEST_SHA, key);
      expect(failed.status).toBe(500);
      expect(failed.body).toMatchObject({ code: 'internal_error', retryable: false });
    } finally {
      await stack.ownerQuery(migration);
    }
    const after = await publish(id, EXEC_SHA, MANIFEST_SHA, key);
    expect(after.status, JSON.stringify(after.body)).toBe(201);
  });
});
