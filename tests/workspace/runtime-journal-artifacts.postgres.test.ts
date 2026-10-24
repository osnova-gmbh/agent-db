import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { ownerCallCreateWork } from './work-lineage-settlement-kind.helpers.ts';
import {
  startExecution,
  storeOutput,
  grant,
  payload,
  publishAndReplace,
  readBytes,
  type ArtifactRef,
} from './runtime-journal-artifacts.helpers.ts';

describe('bounded Runtime journal artifact grants', () => {
  let stack: ClaimMaterializationStack;
  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-runtime-journal',
      port: 55627,
      adminPort: 18927,
    });
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('reads an uploaded >64KiB journal and only listed outputs after replacement and API restart', async () => {
    const active = await startExecution(stack, 'journal-large');
    const listed = await storeOutput(stack, active, '{"listed":true}');
    const hidden = await storeOutput(stack, active, '{"transitive":"forbidden"}');
    const content = JSON.stringify({
      format: 'cogit.runtime.journal.v1',
      state: { opaquePadding: 'x'.repeat(80_000), reference: hidden },
    });
    const index = await storeOutput(stack, active, content);
    expect(index.size).toBeGreaterThan(64 * 1024);
    const replacement = await publishAndReplace(
      stack,
      active,
      payload(active, index, [grant(listed)]),
    );
    expect((await readBytes(stack, replacement, index.id)).bytes.toString()).toBe(content);
    expect((await readBytes(stack, replacement, listed.id)).status).toBe(200);
    expect((await readBytes(stack, replacement, hidden.id)).status).toBe(404);
    expect([401, 409]).toContain((await readBytes(stack, active.resource, index.id)).status);
    await stack.restartApi();
    expect((await readBytes(stack, replacement, index.id)).bytes.toString()).toBe(content);
    await stack.ownerQuery(
      "UPDATE core.work_attempts SET token_hash=decode($2,'hex') WHERE attempt_id=$1::uuid",
      [replacement.attemptId, 'ab'.repeat(32)],
    );
    expect([401, 409]).toContain((await readBytes(stack, replacement, index.id)).status);
  }, 120_000);

  it('does not turn explicit grants into same-run sibling or unproven-upload authority', async () => {
    const active = await startExecution(stack, 'journal-lineage');
    const runId = String(active.query.body['runId']);
    const pool = await stack.ownerQuery('SELECT pool_id FROM core.runs WHERE run_id=$1::uuid', [
      runId,
    ]);
    const dispatchId = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA!, {
      workItemId: randomUUID(),
      dispatchId,
      parentShape: 'run',
      runId,
      poolId: String(pool.rows[0]?.['pool_id']),
    });
    const { resource } = await claimAndParse(stack, dispatchId, 'journal-sibling');
    const started = await stack.post(
      '/v1/worker/attempts/' + resource.attemptId + '/executions',
      { generation: resource.generation },
      stack.workerAttempt(resource.token, randomUUID()),
    );
    expect(started.status).toBe(201);
    const sibling = await storeOutput(
      stack,
      { ...active, resource, executionId: String(started.body['executionId']) },
      '{"sibling":true}',
    );
    const unlinked = await storeOutput(stack, active, '{"missing":"output-link"}');
    await stack.ownerQuery(
      "DELETE FROM core.artifact_links WHERE object_id=$1::uuid AND artifact_id=$2::uuid AND rel='execution_output'",
      [active.executionId, unlinked.id],
    );
    const index = await storeOutput(stack, active, '{"journal":"lineage"}');
    const replacement = await publishAndReplace(
      stack,
      active,
      payload(active, index, [grant(sibling), grant(unlinked)]),
    );
    expect((await readBytes(stack, replacement, index.id)).status).toBe(200);
    expect((await readBytes(stack, replacement, sibling.id)).status).toBe(404);
    expect((await readBytes(stack, replacement, unlinked.id)).status).toBe(404);
  }, 120_000);

  it.each(['hash', 'size', 'execution', 'root', 'revision', 'mime'] as const)(
    'denies an index with changed %s commitment or checkpoint identity',
    async (kind) => {
      const active = await startExecution(stack, 'journal-tamper-' + kind);
      const index = await storeOutput(stack, active, JSON.stringify({ kind }));
      const altered = { ...index, metadata: { ...index.metadata } };
      const changes: Record<string, unknown> = {};
      if (kind === 'hash') altered.metadata.hash = 'f'.repeat(64);
      if (kind === 'size') altered.size += 1;
      if (kind === 'execution') changes['execution_id'] = randomUUID();
      if (kind === 'root') changes['original_work_id'] = randomUUID();
      if (kind === 'revision') changes['revision'] = 2;
      if (kind === 'mime') changes['index'] = { ...altered, mime_type: 'text/plain' };
      const replacement = await publishAndReplace(
        stack,
        active,
        payload(active, altered, [], changes),
      );
      expect((await readBytes(stack, replacement, index.id)).status).toBe(404);
    },
    60_000,
  );

  it('validates all compact grants before yielding any index or prefix', async () => {
    const active = await startExecution(stack, 'journal-shapes');
    const index = await storeOutput(stack, active, '{"index":"shapes"}');
    const ref: ArtifactRef = {
      id: '00000000-0000-0000-0000-000000000001',
      mime_type: 'application/json',
      size: 0,
      metadata: { hash: 'a'.repeat(64) },
    };
    const value = payload(active, index, [grant(ref)]);
    const enumerate = async (body: Record<string, unknown>): Promise<number> => {
      const result = await stack.ownerQuery(
        'SELECT count(*)::int AS n FROM core.runtime_checkpoint_artifact_refs($1::jsonb)',
        [JSON.stringify(body)],
      );
      return Number(result.rows[0]?.['n']);
    };
    expect(await enumerate(value)).toBe(2);
    const original = value['runtime'] as Record<string, unknown>;
    const malformed: Array<Record<string, unknown>> = [
      { artifacts: null },
      { artifacts: {} },
      { artifacts: [grant(ref), null] },
      { artifacts: [grant(ref), grant(ref)] },
      { artifacts: [[ref.id, ref.metadata.hash]] },
      { artifacts: [[ref.id, ref.metadata.hash, 0, 'extra']] },
      { artifacts: [[ref.id, ref.metadata.hash, -1]] },
      { artifacts: [[ref.id, ref.metadata.hash, 1048577]] },
      { artifacts: [[ref.id, ref.metadata.hash, '0']] },
      { artifacts: [[ref.id, 'A'.repeat(64), 0]] },
      { artifacts: [grant(index)] },
      { artifacts: [['00000000-0000-0000-0000-000000000002', ref.metadata.hash, 0], grant(ref)] },
      { index: { ...index, extra: true } },
      { index: { ...index, metadata: { ...index.metadata, extra: true } } },
      { index: { ...index, size: 0 } },
      { revision: 1_000_000_001 },
    ];
    for (const change of malformed) {
      expect(
        await enumerate({ ...value, runtime: { ...original, ...change } }),
        JSON.stringify(change),
      ).toBe(0);
    }
    const grants = Array.from({ length: 400 }, (_, i) => [
      '00000000-0000-0000-0000-' + (i + 1).toString(16).padStart(12, '0'),
      ref.metadata.hash,
      0,
    ]);
    expect(await enumerate({ ...value, runtime: { ...original, artifacts: grants } })).toBe(401);
    expect(
      await enumerate({
        ...value,
        runtime: {
          ...original,
          artifacts: [...grants, ['00000000-0000-0000-0000-ffffffffffff', ref.metadata.hash, 0]],
        },
      }),
    ).toBe(0);
  }, 60_000);

  it('advertises v2 only through authenticated exact-cohort module readiness', async () => {
    const path = '/v1/worker/module-readiness?installationId=' + stack.ids.installationA;
    const ready = await stack.get(path, stack.worker('worker-1', 'journal-readiness'));
    expect(ready.status, JSON.stringify(ready.body)).toBe(200);
    expect(ready.body['runtimeContinuationFormats']).toEqual([
      'cogit.runtime.continuation.v1',
      'cogit.runtime.continuation.v2',
    ]);
    const foreign = await stack.get(
      '/v1/worker/module-readiness?installationId=' + randomUUID(),
      stack.worker('worker-1', 'journal-foreign-readiness'),
    );
    expect([403, 404]).toContain(foreign.status);
    expect(foreign.body).not.toHaveProperty('runtimeContinuationFormats');
    await stack.ownerQuery(
      "UPDATE core.pool_workers SET status='disabled' WHERE principal_id=$1::uuid",
      [stack.ids.worker2],
    );
    const revoked = await stack.get(path, stack.worker('worker-2', 'revoked-readiness'));
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(403);
    expect(revoked.body['code']).toBe('permission_denied');
    expect(revoked.body).not.toHaveProperty('runtimeContinuationFormats');
    const unauthenticated = await stack.get(path, {});
    expect([401, 403]).toContain(unauthenticated.status);
  });
});
