import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest, recordCompiledContext } from '../../packages/database/src/index.ts';
import { CONFIG_DIGEST, REDACTION_DIGEST } from './compiled-context-exact.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import {
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

const port = 55490;
const CANARY = 'CANARY_agentdb-ws5-compiled-context-exact-storage_do_not_print';

async function recordExactViaDb(
  stack: ActionArtifactStack,
  input: {
    manifestId: string;
    snapshotId: string;
    renderedArtifactId: string;
    renderedSha256: string;
    itemVersions: unknown[];
    idempotencyKey: string;
    requestHash: Buffer;
  },
) {
  const client = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'agentdb_api',
    password: CANARY,
    database: 'agentdb',
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await beginRequest(client, {
      scope: 'tenant',
      tenantId: stack.ids.tenantA,
      principalId: stack.ids.ada,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    });
    const body = await recordCompiledContext(client, {
      manifestId: input.manifestId,
      snapshotId: input.snapshotId,
      renderedArtifactId: input.renderedArtifactId,
      renderedSha256: input.renderedSha256,
      templateVersion: 1,
      compilerVersion: 1,
      configurationDigest: CONFIG_DIGEST,
      redactionPolicyVersion: 1,
      redactionResult: { redactedFieldCount: 0, digest: REDACTION_DIGEST },
      policyBindingVersions: [{ policyKey: 'default', policyVersion: 1 }],
      tokenCount: 42,
      itemVersions: input.itemVersions,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
    });
    await client.query('COMMIT');
    return body;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

describe('compiled context exact object-store retrieval', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    process.env[ROLE_CANARY_ENV] = CANARY;
    stack = await startActionArtifactStack({
      project: 'agentdb-ws5-compiled-context-exact-storage',
      port,
      adminPort: 18130,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('finalizes real bytes, records exact snapshot, and retrieves byte-for-byte content', async () => {
    const rendered = `exact-storage-bytes-${Date.now()}`;
    const item = await stack.post(
      '/v1/context-items',
      {
        authorityClass: 'evidence',
        provenance: 'compiler',
        classification: 'internal',
        content: rendered,
      },
      stack.ada('ws5-ex-store-item'),
    );
    expect(item.status).toBe(201);
    const manifest = await stack.post(
      '/v1/context-manifests',
      {
        maxClassification: 'internal',
        itemIds: [item.body['itemId']],
      },
      stack.ada('ws5-ex-store-man'),
    );
    expect(manifest.status).toBe(201);
    const art = await finalizeArtifactViaApi(stack, rendered, 'ws5-ex-store-art');
    const itemVersions = [
      {
        itemId: String(item.body['itemId']),
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: String(item.body['sha256']),
      },
    ];
    const snapshotId = randomUUID();
    const idempotencyKey = `ws5-ex-store-${snapshotId}`;
    const requestHash = createHash('sha256').update(idempotencyKey, 'utf8').digest();
    const recorded = await recordExactViaDb(stack, {
      manifestId: String(manifest.body['manifestId']),
      snapshotId,
      renderedArtifactId: art.artifactId,
      renderedSha256: art.sha256,
      itemVersions,
      idempotencyKey,
      requestHash,
    });
    expect(recorded['sha256']).toBe(art.sha256);
    expect(recorded['artifactId']).toBe(art.artifactId);
    const content = await stack.get(
      `/v1/artifacts/${art.artifactId}/content`,
      stack.ada('ws5-ex-store-get'),
    );
    expect(content.status).toBe(200);
    expect(content.body['content']).toBe(rendered);
    expect(content.body['sha256']).toBe(sha256Hex(rendered));
    expect(content.body['sha256']).toBe(art.sha256);
    expect(recorded['sha256']).toBe(sha256Hex(rendered));
  }, 120_000);
});
