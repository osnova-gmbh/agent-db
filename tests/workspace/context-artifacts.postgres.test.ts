import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SENTINELS,
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('context and artifacts', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-context-artifacts',
      port: 55456,
      adminPort: 18093,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('compiles exact UTF-8 from authorized, classified, budgeted manifest inputs', async () => {
    const high = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'typed_state',
        provenance: 'case.state',
        classification: 'internal',
        slot: 'goal',
        content: 'ship context',
      },
      stack.ada('m4-25-high'),
    );
    const low = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'summaries',
        provenance: 'hypothesis',
        classification: 'internal',
        slot: 'goal',
        content: 'overwrite goal',
      },
      stack.ada('m4-25-low'),
    );
    const secret = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'user_request',
        provenance: 'user',
        classification: 'restricted',
        content: 'classified secret',
      },
      stack.ada('m4-25-secret'),
    );
    expect(high.status).toBe(201);
    expect(low.status).toBe(201);
    expect(secret.status).toBe(201);
    const manifest = await stack.post(
      '/v1/context-manifests',
      {
        maxClassification: 'internal',
        budgetBytes: 4096,
        budgetItems: 8,
        itemIds: [high.body['itemId'], low.body['itemId'], secret.body['itemId']],
      },
      stack.ada('m4-25-man'),
    );
    expect(manifest.status).toBe(201);
    const items = manifest.body['items'] as Array<Record<string, unknown>>;
    expect(items.some((item) => item['authorityClass'] === 'typed_state')).toBe(true);
    expect(items.some((item) => item['itemId'] === secret.body['itemId'])).toBe(false);
    expect(items.filter((item) => item['authorityClass'] === 'summaries')).toHaveLength(0);
    const compiled = await stack.post(
      `/v1/context-manifests/${String(manifest.body['manifestId'])}/compile`,
      {},
      stack.ada('m4-25-cmp'),
    );
    expect(compiled.status).toBe(200);
    const canonical = String(compiled.body['canonicalUtf8']);
    expect(canonical).toContain('ship context');
    expect(canonical).not.toContain('overwrite goal');
    expect(canonical).not.toContain('classified secret');
    expect(compiled.body['sha256']).toBe(sha256Hex(canonical));
    expect(compiled.body['classificationRegistryVersion'] ?? 1).toBeTruthy();
  }, 120_000);

  it('hash-verifies large artifacts and rejects expired or replaced lease finalization', async () => {
    const body = `${'x'.repeat(70_000)}`;
    const digest = sha256Hex(body);
    const alloc = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: digest,
        byteLength: Buffer.byteLength(body),
      },
      stack.ada('m4-26-alloc'),
    );
    expect(alloc.status).toBe(201);
    await stack.putContent(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/content`,
      body,
      stack.ada('m4-26-up'),
    );
    const replaced = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: digest,
        byteLength: Buffer.byteLength(body),
      },
      stack.ada('m4-26-repl'),
    );
    expect(replaced.status).toBe(201);
    const stale = await stack.post(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
      { sha256: digest, byteLength: Buffer.byteLength(body) },
      stack.ada('m4-26-stale'),
    );
    expect(stale.status).toBe(409);
    await stack.putContent(
      `/v1/artifact-uploads/${String(replaced.body['uploadId'])}/content`,
      body,
      stack.ada('m4-26-up2'),
    );
    const live = await stack.post(
      `/v1/artifact-uploads/${String(replaced.body['uploadId'])}/finalize`,
      { sha256: digest, byteLength: Buffer.byteLength(body) },
      stack.ada('m4-26-fin'),
    );
    expect(live.status).toBe(200);
    expect(live.body['sha256']).toBe(digest);
    const got = await stack.get(
      `/v1/artifacts/${String(live.body['artifactId'])}`,
      stack.ada('m4-26-g'),
    );
    expect(got.status).toBe(200);
    const content = await stack.get(
      `/v1/artifacts/${String(live.body['artifactId'])}/content`,
      stack.ada('m4-26-c'),
    );
    expect(content.status).toBe(200);
    expect(content.body['content']).toBe(body);
    expect(content.body['sha256']).toBe(digest);
    const expiredAlloc = await stack.post(
      '/v1/artifact-uploads',
      { mediaType: 'text/plain', classification: 'public', sha256: sha256Hex('expire-me') },
      stack.ada('m4-26-exp-a'),
    );
    await stack.ownerQuery(`SELECT core.set_test_clock(core.now() + interval '20 minutes')`);
    const expired = await stack.post(
      `/v1/artifact-uploads/${String(expiredAlloc.body['uploadId'])}/finalize`,
      { sha256: sha256Hex('expire-me'), byteLength: 9 },
      stack.ada('m4-26-exp-f'),
    );
    expect(expired.status).toBe(409);
    await stack.ownerQuery(`DELETE FROM core.test_clock`);
    const liveHandle = String(replaced.body['handle']);
    await stack.cleanupOrphans();
    const liveBytes = await stack.store.read(liveHandle);
    expect(Buffer.from(liveBytes).toString('utf8')).toBe(body);
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'evidence',
        provenance: 'upload',
        classification: 'internal',
        artifactId: live.body['artifactId'],
      },
      stack.ada('m4-26-item'),
    );
    expect(item.status).toBe(201);
    expect(item.body['sha256']).toBe(digest);
  }, 120_000);

  it('hides artifacts and context from another tenant', async () => {
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'preferences',
        provenance: 'user',
        classification: 'internal',
        content: 'hidden',
      },
      stack.ada('m4-iso-item'),
    );
    const bytes = SENTINELS.artifactBody;
    const digest = sha256Hex(bytes);
    const alloc = await stack.post(
      '/v1/artifact-uploads',
      { mediaType: 'text/plain', classification: 'internal', sha256: digest },
      stack.ada('m4-iso-up'),
    );
    await stack.putContent(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/content`,
      bytes,
      stack.ada('m4-iso-up-content'),
    );
    const art = await stack.post(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
      { sha256: digest, byteLength: Buffer.byteLength(bytes) },
      stack.ada('m4-iso-fin'),
    );
    expect(
      (await stack.get(`/v1/artifacts/${String(art.body['artifactId'])}`, stack.bev('m4-iso-g')))
        .status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          `/v1/context-manifests`,
          { maxClassification: 'restricted', itemIds: [item.body['itemId']] },
          stack.bev('m4-iso-m'),
        )
      ).body['itemCount'] ?? 0,
    ).toBe(0);
  }, 120_000);
});
