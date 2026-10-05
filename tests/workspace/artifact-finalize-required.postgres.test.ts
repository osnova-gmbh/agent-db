import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  claimWorkerRun,
  finalizeArtifactViaApi,
  RESULT_SHA,
  seedFinalizedArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('artifact finalize required success paths', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-artifact-finalize-required',
      port: 55482,
      adminPort: 18122,
    });
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: RESULT_SHA,
      byteLength: 32,
      mediaType: 'application/json',
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('records the current schema component version', async () => {
    const row = await stack.ownerQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
    );
    expect(row.rows[0]?.['version']).toBe('000167__invoice_database_governance_release');
  });

  it('records evidence via allocate, upload, finalize, and links without new artifact rows', async () => {
    const body = `evidence-http-${Date.now()}`;
    const art = await finalizeArtifactViaApi(stack, body, 'ws5-ev-http');
    const ctx = await claimWorkerRun(stack, 'http-ev');
    const exec = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/executions`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, `ws5-ex-${ctx.nonce}`),
    );
    expect(exec.status).toBe(201);
    const beforeEvidence = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifacts ORDER BY id;`,
    );
    const evidence = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/evidence`,
      { generation: ctx.generation, sha256: art.sha256 },
      stack.workerAttempt(ctx.token, `ws5-ev-${ctx.nonce}`),
    );
    expect(evidence.status).toBe(200);
    expect(evidence.body['artifactId']).toBe(art.artifactId);
    const afterEvidence = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifacts ORDER BY id;`,
    );
    expect(afterEvidence.rows.map((r) => r['id'])).toEqual(beforeEvidence.rows.map((r) => r['id']));
    const link = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifact_links
        WHERE artifact_id = $1::uuid AND rel = 'evidence'`,
      [art.artifactId],
    );
    expect(link.rowCount).toBeGreaterThan(0);
  }, 120_000);

  it('completes attempt against pre-finalized result artifact without inserting artifacts', async () => {
    const ctx = await claimWorkerRun(stack, 'http-result');
    const beforeIds = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifacts ORDER BY id;`,
    );
    const exec = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/executions`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, `ws5-ex-res-${ctx.nonce}`),
    );
    expect(exec.status).toBe(201);
    await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/finish`,
      { generation: ctx.generation, lifecycle: 'succeeded' },
      stack.workerAttempt(ctx.token, `ws5-fn-res-${ctx.nonce}`),
    );
    const done = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/complete`,
      { generation: ctx.generation, resultSha256: RESULT_SHA },
      stack.workerAttempt(ctx.token, `ws5-cp-res-${ctx.nonce}`),
    );
    expect(done.status).toBe(200);
    const resultRow = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifacts
        WHERE tenant_id = $1::uuid AND sha256 = decode($2, 'hex')`,
      [stack.ids.tenantA, RESULT_SHA],
    );
    expect(done.body['resultArtifactId']).toBe(resultRow.rows[0]?.['id']);
    const afterIds = await stack.ownerQuery(
      `SELECT artifact_id::text AS id FROM core.artifacts ORDER BY id;`,
    );
    expect(afterIds.rows.map((r) => r['id'])).toEqual(beforeIds.rows.map((r) => r['id']));
  }, 120_000);

  it('accepts artifact-backed context when request classification matches finalized artifact', async () => {
    const art = await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: 'f'.repeat(64),
      byteLength: 15,
      mediaType: 'text/plain',
      classification: 'confidential',
      classificationRegistryVersion: 2,
    });
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'evidence',
        provenance: 'upload',
        classification: 'confidential',
        artifactId: art.artifactId,
      },
      stack.ada('ws5-ctx-item'),
    );
    expect(item.status).toBe(201);
    expect(item.body['sha256']).toBe(art.sha256);
    expect(item.body['classification']).toBe('confidential');
    expect(item.body['classificationRegistryVersion']).toBe(2);
  }, 60_000);
});
