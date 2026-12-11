import './existing-postgres.setup.ts';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InputAttachment } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

describe('attempt-authorized binary artifacts', () => {
  let stack: ClaimMaterializationStack;
  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-binary-artifacts',
      port: process.env['AGENTDB_TEST_EXISTING_POSTGRES'] === '1' ? 55524 : 55519,
      adminPort: 18169,
    });
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function hostArtifact(
    bytes: Buffer,
    key: string,
    otherTenant = false,
  ): Promise<InputAttachment> {
    const auth = otherTenant ? stack.bev : stack.ada;
    const commitment = {
      sha256: digest(bytes),
      byteLength: bytes.length,
      mediaType: 'application/pdf',
    };
    const allocation = await stack.post(
      '/v1/artifact-uploads',
      { ...commitment, classification: 'restricted' },
      auth(key + '-allocate'),
    );
    expect(allocation.status).toBe(201);
    const upload = `/v1/artifact-uploads/${allocation.body['uploadId']}`;
    expect((await stack.putContent(upload + '/content', bytes, auth(key + '-put'))).status).toBe(
      200,
    );
    const result = await stack.post(
      upload + '/finalize',
      { sha256: commitment.sha256, byteLength: bytes.length },
      auth(key + '-finalize'),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return { artifactId: String(result.body['artifactId']), ...commitment };
  }

  async function execution(
    key: string,
    inputAttachments: InputAttachment[] = [],
    embeddedId?: string,
  ) {
    const admitted = await acceptQueryWithFinalizedInput(
      stack,
      key,
      JSON.stringify({ instruction: key, artifactId: embeddedId }),
      { inputAttachments },
    );
    expect(admitted.query.status, JSON.stringify(admitted.query.body)).toBe(202);
    const { resource } = await claimAndParse(
      stack,
      String(admitted.query.body['dispatchId']),
      key + '-claim',
    );
    const started = await stack.post(
      `/v1/worker/attempts/${resource.attemptId}/executions`,
      { generation: resource.generation },
      stack.workerAttempt(resource.token, key + '-start'),
    );
    expect(started.status).toBe(201);
    return {
      ...admitted,
      resource,
      executionId: String(started.body['executionId']),
    };
  }

  async function rawGet(path: string, headers: Record<string, string>) {
    const response = await fetch(stack.apiBaseUrl() + path, { headers });
    return {
      status: response.status,
      bytes: Buffer.from(await response.arrayBuffer()),
      type: response.headers.get('content-type'),
    };
  }

  it('does not finalize an allocated artifact whose bytes were never uploaded', async () => {
    const body = Buffer.from('missing host artifact bytes');
    const allocation = await stack.post(
      '/v1/artifact-uploads',
      {
        sha256: digest(body),
        byteLength: body.length,
        mediaType: 'text/plain',
        classification: 'internal',
      },
      stack.ada('missing-bytes-allocate'),
    );
    expect(allocation.status).toBe(201);
    const finalized = await stack.post(
      '/v1/artifact-uploads/' + allocation.body.uploadId + '/finalize',
      { sha256: digest(body), byteLength: body.length },
      stack.ada('missing-bytes-finalize'),
    );
    expect(finalized.status).toBe(404);
    expect(
      (
        await stack.ownerQuery('SELECT lifecycle FROM core.artifact_uploads WHERE upload_id=$1', [
          allocation.body.uploadId,
        ])
      ).rows[0].lifecycle,
    ).toBe('allocated');
  });

  it('reuses finalized canonical host content and rejects changed metadata', async () => {
    const body = Buffer.concat([Buffer.from('%PDF-host-dedup\n'), Buffer.alloc(80_000, 71)]);
    const results = [
      await hostArtifact(body, 'host-dedup-a'),
      await hostArtifact(body, 'host-dedup-b'),
    ];
    expect(results[0].artifactId).toBe(results[1].artifactId);
    const canonical = await stack.get(
      `/v1/artifacts/${results[0].artifactId}`,
      stack.ada('host-dedup-read'),
    );
    expect(canonical.body).toMatchObject({
      mediaType: 'application/pdf',
      byteLength: body.length,
      classification: 'restricted',
    });
    for (const changed of [{ mediaType: 'application/json' }, { classification: 'public' }]) {
      const key = 'host-incompatible-' + Object.keys(changed)[0];
      const allocated = await stack.post(
        '/v1/artifact-uploads',
        {
          sha256: digest(body),
          byteLength: body.length,
          mediaType: 'application/pdf',
          classification: 'restricted',
          ...changed,
        },
        stack.ada(key + '-allocate'),
      );
      expect(allocated.status).toBe(201);
      const prefix = `/v1/artifact-uploads/${allocated.body['uploadId']}`;
      expect(
        (await stack.putContent(prefix + '/content', body, stack.ada(key + '-put'))).status,
      ).toBe(200);
      expect(
        (
          await stack.post(
            prefix + '/finalize',
            { sha256: digest(body), byteLength: body.length },
            stack.ada(key + '-finalize'),
          )
        ).status,
      ).toBe(400);
    }
    expect(
      (
        await rawGet(`/v1/artifacts/${results[0].artifactId}/bytes`, stack.ada('host-dedup-bytes'))
      ).bytes.equals(body),
    ).toBe(true);
  }, 30_000);

  it('round trips 5,000,000 binary bytes, replays once, and retrieves after API replacement', async () => {
    const source = Buffer.alloc(5_000_000, 255);
    source.write('%PDF-1.7\n');
    const ref = await hostArtifact(source, 'binary-source');
    const active = await execution('binary-round-trip', [ref]);
    const auth = (key: string) => stack.workerAttempt(active.resource.token, key);
    const readPath = `/v1/worker/attempts/${active.resource.attemptId}/artifacts/${ref.artifactId}`;
    expect((await stack.get(readPath, auth('metadata'))).body).not.toHaveProperty('handle');
    const fetched = await rawGet(readPath + '/bytes', auth('source'));
    expect(fetched.status).toBe(200);
    expect(fetched.type).toBe('application/octet-stream');
    expect(fetched.bytes.equals(source)).toBe(true);
    const output = Buffer.from(source);
    output[output.length - 1] = 128;
    const body = {
      generation: active.resource.generation,
      mediaType: 'application/pdf',
      sha256: digest(output),
      byteLength: output.length,
    };
    const prefix = `/v1/worker/executions/${active.executionId}/artifact-uploads`;
    const allocation = await stack.post(prefix, body, auth('allocate'));
    expect(allocation.status, JSON.stringify(allocation.body)).toBe(201);
    expect(allocation.body).not.toHaveProperty('handle');
    expect(await stack.post(prefix, body, auth('allocate'))).toEqual(allocation);
    expect(
      (await stack.post(prefix, { ...body, sha256: 'a'.repeat(64) }, auth('allocate'))).status,
    ).toBe(409);
    const upload = prefix + '/' + allocation.body['uploadId'];
    expect((await stack.putContent(upload + '/content', output, auth('put'))).status).toBe(200);
    // Lost upload response: the same bytes may safely be uploaded again before finalization.
    expect((await stack.putContent(upload + '/content', output, auth('put'))).status).toBe(200);
    const finish = {
      generation: body.generation,
      sha256: body.sha256,
      byteLength: body.byteLength,
    };
    const results = await Promise.all(
      [1, 2].map(() => stack.post(upload + '/finalize', finish, auth('finalize'))),
    );
    expect(results[0].status, JSON.stringify(results[0].body)).toBe(201);
    expect(results[1]).toEqual(results[0]);
    expect(results[0].body).not.toHaveProperty('handle');
    expect(results[0].body['artifactId']).not.toBe(allocation.body['uploadId']);
    const count = await stack.ownerQuery(
      "SELECT count(*)::int AS n FROM core.events WHERE type_key = 'execution.evidence' AND payload->>'executionId' = $1",
      [active.executionId],
    );
    expect(count.rows[0]['n']).toBe(1);
    await stack.restartApi();
    const persisted = await rawGet(
      `/v1/artifacts/${results[0].body['artifactId']}/bytes`,
      stack.ada('persisted'),
    ).catch(() =>
      rawGet(
        `/v1/artifacts/${results[0].body['artifactId']}/bytes`,
        stack.ada('persisted-reconnect'),
      ),
    );
    expect(persisted.status).toBe(200);
    expect(persisted.bytes.equals(output)).toBe(true);
    expect(
      (
        await rawGet(
          `/v1/artifacts/${results[0].body['artifactId']}/bytes`,
          stack.bev('other-tenant'),
        )
      ).status,
    ).toBe(404);
    await stack.expireFixtureAttempt(active.resource.attemptId);
    const successor = await claimAndParse(
      stack,
      String(active.query.body['dispatchId']),
      'binary-round-trip-successor',
    );
    expect([401, 409]).toContain((await rawGet(readPath + '/bytes', auth('old'))).status);
    const successorRead = await rawGet(
      `/v1/worker/attempts/${successor.resource.attemptId}/artifacts/${ref.artifactId}/bytes`,
      stack.workerAttempt(successor.resource.token, 'binary-round-trip-replacement'),
    );
    expect(successorRead.status).toBe(200);
    expect(successorRead.bytes.equals(source)).toBe(true);
  }, 60_000);

  it('never authorizes IDs merely embedded in JSON and freezes admitted attachment sets', async () => {
    const ref = await hostArtifact(Buffer.from('%PDF-unrelated\xff', 'latin1'), 'unrelated');
    const active = await execution('unrelated-reference', [], ref.artifactId);
    const path = `/v1/worker/attempts/${active.resource.attemptId}/artifacts/${ref.artifactId}/bytes`;
    expect(
      (await rawGet(path, stack.workerAttempt(active.resource.token, 'not-admitted'))).status,
    ).toBe(404);
    const intake = await stack.post(
      '/v1/case-intakes',
      {
        source: 'test',
        externalEventId: randomUUID(),
        artifactId: active.input.artifactId,
        artifact: {
          sha256: active.input.sha256,
          byteLength: active.input.byteLength,
          mediaType: active.input.mediaType,
          classification: active.input.classification,
        },
        sourceType: 'test.pdf',
      },
      stack.ada('intake'),
    );
    expect(intake.status).toBe(201);
    const triage = `/v1/case-intakes/${intake.body['intakeId']}/triage`;
    const first = await stack.post(
      triage,
      { installationId: stack.ids.installationA, inputAttachments: [ref] },
      stack.ada('triage'),
    );
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    expect(
      await stack.post(
        triage,
        { installationId: stack.ids.installationA, inputAttachments: [ref] },
        stack.ada('triage-replay'),
      ),
    ).toEqual(first);
    expect(
      (
        await stack.post(
          triage,
          { installationId: stack.ids.installationA },
          stack.ada('triage-changed'),
        )
      ).status,
    ).toBe(409);
    const { resource } = await claimAndParse(
      stack,
      String(first.body['dispatchId']),
      'triage-claim',
    );
    expect(
      (
        await rawGet(
          `/v1/worker/attempts/${resource.attemptId}/artifacts/${ref.artifactId}/bytes`,
          stack.workerAttempt(resource.token, 'triage-read'),
        )
      ).status,
    ).toBe(200);
    const foreign = await hostArtifact(Buffer.from('%PDF-foreign'), 'foreign', true);
    for (const bad of [
      foreign,
      { ...ref, sha256: 'a'.repeat(64) },
      { ...ref, byteLength: ref.byteLength + 1 },
    ]) {
      const query = await stack.post(
        '/v1/queries',
        {
          installationId: stack.ids.installationA,
          input: { sha256: active.input.sha256 },
          inputAttachments: [bad],
        },
        stack.ada(randomUUID()),
      );
      expect([400, 404]).toContain(query.status);
    }
  }, 60_000);

  it('rejects missing bytes, wrong commitments, oversized uploads, and stale writes', async () => {
    const active = await execution('invalid-binary');
    let current = active.resource;
    const auth = (key: string) => stack.workerAttempt(current.token, key);
    const bytes = Buffer.from('%PDF-\xff\x00\x80', 'latin1');
    const body = {
      generation: current.generation,
      mediaType: 'application/pdf',
      sha256: digest(bytes),
      byteLength: bytes.length,
    };
    const prefix = `/v1/worker/executions/${active.executionId}/artifact-uploads`;
    expect(
      (await stack.post(prefix, { ...body, byteLength: 5_000_001 }, auth('oversized'))).status,
    ).toBe(400);
    const allocation = await stack.post(prefix, body, auth('allocate-invalid'));
    expect(allocation.status).toBe(201);
    const upload = prefix + '/' + allocation.body['uploadId'];
    const finish = {
      generation: current.generation,
      sha256: body.sha256,
      byteLength: body.byteLength,
    };
    expect((await stack.post(upload + '/finalize', finish, auth('no-bytes'))).status).not.toBe(201);
    expect(
      (await stack.putContent(upload + '/content', Buffer.alloc(bytes.length), auth('bad-hash')))
        .status,
    ).toBe(400);
    expect(
      (await stack.putContent(upload + '/content', bytes.subarray(1), auth('short'))).status,
    ).toBe(400);
    expect(
      (await stack.putContent(upload + '/content', Buffer.concat([bytes, bytes]), auth('long')))
        .status,
    ).toBe(400);
    expect(
      (
        await stack.post(
          upload + '/finalize',
          { ...finish, byteLength: bytes.length - 1 },
          auth('bad-final-size'),
        )
      ).status,
    ).toBe(400);
    const originalWrite = stack.store.writeStream.bind(stack.store);
    let rotationError: unknown;
    stack.store.writeStream = async (handle, body, expected) => {
      const written = await originalWrite(handle, body, expected);
      try {
        await stack.expireFixtureAttempt(active.resource.attemptId);
        const rotated = await claimAndParse(
          stack,
          String(active.query.body['dispatchId']),
          'invalid-binary-redelivery',
        );
        current = rotated.resource;
      } catch (error) {
        rotationError = error;
        throw error;
      }
      return written;
    };
    try {
      const staleWrite = await stack.putContent(
        upload + '/content',
        bytes,
        auth('rotated-during-upload'),
      );
      if (rotationError) throw rotationError;
      expect([401, 409], JSON.stringify(staleWrite.body)).toContain(staleWrite.status);
    } finally {
      stack.store.writeStream = originalWrite;
    }
    const stale = stack.workerAttempt(active.resource.token, 'stale-finalize');
    expect([401, 409]).toContain((await stack.post(upload + '/finalize', finish, stale)).status);
    expect([401, 409]).toContain(
      (await stack.post(upload + '/finalize', finish, auth('wrong-attempt-finalize'))).status,
    );
    const started = await stack.post(
      `/v1/worker/attempts/${current.attemptId}/executions`,
      { generation: current.generation },
      auth('start-successor'),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const successorPrefix = `/v1/worker/executions/${started.body['executionId']}/artifact-uploads`;
    const successorBody = { ...body, generation: current.generation };
    const successor = await stack.post(successorPrefix, successorBody, auth('allocate-successor'));
    expect(successor.status, JSON.stringify(successor.body)).toBe(201);
    const successorUpload = `${successorPrefix}/${successor.body['uploadId']}`;
    expect(
      (await stack.putContent(successorUpload + '/content', bytes, auth('put-successor'))).status,
    ).toBe(200);
    expect(
      (
        await stack.post(
          successorUpload + '/finalize',
          { ...finish, generation: current.generation },
          auth('finalize-successor'),
        )
      ).status,
    ).toBe(201);
  }, 60_000);

  it('reconciles a deduplicated finalization after temporary upload cleanup', async () => {
    const bytes = Buffer.alloc(70_001, 192);
    bytes.write('%PDF-deduplicated');
    const ref = await hostArtifact(bytes, 'deduplicated-source');
    const active = await execution('deduplicated-publication', [ref]);
    const auth = (key: string) => stack.workerAttempt(active.resource.token, key);
    const prefix = `/v1/worker/executions/${active.executionId}/artifact-uploads`;
    const body = {
      generation: active.resource.generation,
      mediaType: ref.mediaType,
      sha256: ref.sha256,
      byteLength: ref.byteLength,
    };
    const allocation = await stack.post(prefix, body, auth('dedup-allocate'));
    expect(allocation.status).toBe(201);
    const upload = `${prefix}/${allocation.body['uploadId']}`;
    expect((await stack.putContent(upload + '/content', bytes, auth('dedup-put'))).status).toBe(
      200,
    );
    const finish = {
      generation: body.generation,
      sha256: body.sha256,
      byteLength: body.byteLength,
    };
    const finalized = await stack.post(upload + '/finalize', finish, auth('dedup-finalize'));
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(201);
    expect(finalized.body['artifactId']).toBe(ref.artifactId);
    const temporary = await stack.ownerQuery(
      'SELECT handle, lifecycle FROM core.artifact_uploads WHERE upload_id = $1::uuid',
      [allocation.body['uploadId']],
    );
    expect(temporary.rows[0]['lifecycle']).toBe('expired');
    await stack.cleanupOrphans();
    await expect(stack.store.read(String(temporary.rows[0]['handle']))).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await stack.post(upload + '/finalize', finish, auth('dedup-finalize'))).toEqual(
      finalized,
    );
  }, 60_000);
});
