import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  claimWorkerRun,
  digestHex,
  finalizeArtifactViaApi,
  seedAllocatedUpload,
  seedFinalizedArtifact,
  seedHashOnlyArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('artifact finalize required rejections', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-artifact-finalize-reject',
      port: 55484,
      adminPort: 18124,
    });
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: digestHex('reject-seed'),
      byteLength: 32,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('rejects hash-only placeholders, unfinalized uploads, and cross-tenant artifacts', async () => {
    const hashOnlySha = digestHex('hash-only');
    const hashOnlyId = await seedHashOnlyArtifact(stack.ownerQuery, stack.ids.tenantA, hashOnlySha);
    const allocatedSha = digestHex('allocated-only');
    await seedAllocatedUpload(stack.ownerQuery, stack.ids.tenantA, { sha256: allocatedSha });
    const otherTenantSha = digestHex('other-tenant');
    const other = await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantB, {
      sha256: otherTenantSha,
    });
    const ctx = await claimWorkerRun(stack, 'reject');
    const exec = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/executions`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, 'ws5-ex-reject'),
    );
    expect(exec.status).toBe(201);
    const executionId = String(exec.body['executionId']);
    for (const [sha256, label] of [
      [hashOnlySha, 'hash-only'],
      [allocatedSha, 'allocated'],
      [otherTenantSha, 'cross-tenant'],
    ] as const) {
      const res = await stack.post(
        `/v1/worker/executions/${executionId}/evidence`,
        { generation: ctx.generation, sha256 },
        stack.workerAttempt(ctx.token, `ws5-ev-${label}`),
      );
      expect(res.status, label).toBe(404);
    }
    expect(
      (
        await stack.post(
          '/v1/context-items',
          {
            authorityClass: 'evidence',
            provenance: 'bad',
            classification: 'internal',
            artifactId: hashOnlyId,
          },
          stack.ada('ws5-ctx-hash-only'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          '/v1/context-items',
          {
            authorityClass: 'evidence',
            provenance: 'bad',
            classification: 'internal',
            artifactId: other.artifactId,
          },
          stack.ada('ws5-ctx-other'),
        )
      ).status,
    ).toBe(404);
  }, 120_000);

  it('rejects artifact-backed context when request classification differs from artifact', async () => {
    const art = await finalizeArtifactViaApi(stack, 'classified payload', 'ws5-ctx-class', {
      classification: 'confidential',
    });
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'evidence',
        provenance: 'upload',
        classification: 'internal',
        artifactId: art.artifactId,
      },
      stack.ada('ws5-ctx-class-mismatch'),
    );
    expect(item.status).toBe(400);
    expect(item.body['code']).toBe('validation_failed');
  }, 60_000);

  it('rejects upload-side handle and metadata drift against artifact row', async () => {
    const base = await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: digestHex('upload-drift'),
      byteLength: 48,
      mediaType: 'application/json',
      classification: 'internal',
    });
    for (const [sql, values, label] of [
      [
        `UPDATE core.artifact_uploads SET handle = $1
          WHERE tenant_id = $2::uuid AND artifact_id = $3::uuid`,
        [`${base.handle}-stale`, stack.ids.tenantA, base.artifactId],
        'handle',
      ],
      [
        `UPDATE core.artifact_uploads SET media_type = 'text/plain'
          WHERE tenant_id = $1::uuid AND artifact_id = $2::uuid`,
        [stack.ids.tenantA, base.artifactId],
        'media_type',
      ],
    ] as const) {
      await stack.ownerQuery(sql, values);
      expect(
        (
          await stack.post(
            '/v1/context-items',
            {
              authorityClass: 'evidence',
              provenance: label,
              classification: 'internal',
              artifactId: base.artifactId,
            },
            stack.ada(`ws5-upload-${label}`),
          )
        ).status,
        label,
      ).toBe(404);
      await stack.ownerQuery(
        `UPDATE core.artifact_uploads
            SET handle = $1, media_type = $2, classification = $3, sha256 = decode($4, 'hex'),
                byte_length = $5
          WHERE tenant_id = $6::uuid AND artifact_id = $7::uuid`,
        [
          base.handle,
          base.mediaType,
          base.classification,
          base.sha256,
          base.byteLength,
          stack.ids.tenantA,
          base.artifactId,
        ],
      );
    }
  }, 60_000);

  it('rejects digest, size, media, class, and handle mismatches fail closed', async () => {
    const base = await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: digestHex('mismatch-base'),
      byteLength: 64,
      mediaType: 'application/json',
      classification: 'confidential',
    });
    for (const mismatch of [
      {
        label: 'sha256',
        sql: `UPDATE core.artifacts SET sha256 = decode($1, 'hex') WHERE artifact_id = $2::uuid`,
        values: [digestHex('wrong-sha'), base.artifactId],
      },
      {
        label: 'byte_length',
        sql: `UPDATE core.artifacts SET byte_length = 99 WHERE artifact_id = $1::uuid`,
        values: [base.artifactId],
      },
      {
        label: 'media_type',
        sql: `UPDATE core.artifacts SET media_type = 'text/plain' WHERE artifact_id = $1::uuid`,
        values: [base.artifactId],
      },
      {
        label: 'classification',
        sql: `UPDATE core.artifacts SET classification = 'public' WHERE artifact_id = $1::uuid`,
        values: [base.artifactId],
      },
      {
        label: 'handle',
        sql: `UPDATE core.artifacts SET storage_uri = $1 WHERE artifact_id = $2::uuid`,
        values: [`${base.handle}-stale`, base.artifactId],
      },
    ]) {
      await stack.ownerQuery(mismatch.sql, mismatch.values);
      expect(
        (
          await stack.post(
            '/v1/context-items',
            {
              authorityClass: 'evidence',
              provenance: mismatch.label,
              classification: 'internal',
              artifactId: base.artifactId,
            },
            stack.ada(`ws5-ctx-${mismatch.label}`),
          )
        ).status,
        mismatch.label,
      ).toBe(404);
      await stack.ownerQuery(
        `UPDATE core.artifacts
            SET sha256 = decode($1, 'hex'), byte_length = $2, media_type = $3,
                classification = $4, storage_uri = $5
          WHERE artifact_id = $6::uuid`,
        [
          base.sha256,
          base.byteLength,
          base.mediaType,
          base.classification,
          base.handle,
          base.artifactId,
        ],
      );
    }
  }, 120_000);
});
