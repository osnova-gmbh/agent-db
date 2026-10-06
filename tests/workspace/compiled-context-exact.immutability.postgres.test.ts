import { bindBaselineEnv } from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  compileCanonicalUtf8,
  compileManifest,
  createCompiledContextExactEnv,
  createContextItem,
  createManifest,
  expectRejectedWrite,
  sha256Hex,
  TENANT_A,
} from './compiled-context-exact.helpers.ts';
import {
  startCompiledContextExactStack,
  stopCompiledContextExactStack,
} from './compiled-context-exact.stack.ts';
import { readSnapshot } from './compiled-context-exact.read.ts';

const stackEnv = createCompiledContextExactEnv('imm', 55789);

describe('compiled context exact immutability and history', () => {
  let pilot: PilotDatabase | undefined;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(stackEnv);
    await startCompiledContextExactStack(stackEnv, pilot);
  }, 240_000);

  afterAll(async () => {
    await stopCompiledContextExactStack(stackEnv, pilot);
  }, 120_000);

  it('rejects UPDATE and DELETE on compiled_context_snapshots', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'typed_state',
        provenance: 'state',
        classification: 'internal',
        content: 'immutable',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const compiled = await compileManifest(TENANT_A, manifest.manifestId, undefined, stackEnv);
    await expectRejectedWrite(
      `UPDATE core.compiled_context_snapshots
          SET token_count = 99
        WHERE snapshot_id = '${compiled.snapshotId}'::uuid;`,
      stackEnv,
    );
    await expectRejectedWrite(
      `DELETE FROM core.compiled_context_snapshots
        WHERE snapshot_id = '${compiled.snapshotId}'::uuid;`,
      stackEnv,
    );
  }, 60_000);

  it('keeps historical snapshot bytes when mutable context advances', async () => {
    const itemId = randomUUID();
    await createContextItem(
      TENANT_A,
      {
        itemId,
        authorityClass: 'user_request',
        provenance: 'operator',
        classification: 'internal',
        content: 'historical-v1',
      },
      stackEnv,
    );
    const manifestV1 = await createManifest(TENANT_A, [itemId], undefined, stackEnv);
    const snapshotV1 = await compileManifest(TENANT_A, manifestV1.manifestId, undefined, stackEnv);
    const canonicalV1 = compileCanonicalUtf8([
      {
        authorityClass: 'user_request',
        provenance: 'operator',
        content: 'historical-v1',
      },
    ]);
    const rowBefore = await readSnapshot(TENANT_A, snapshotV1.snapshotId, stackEnv);
    await createContextItem(
      TENANT_A,
      {
        itemId,
        authorityClass: 'user_request',
        provenance: 'operator',
        classification: 'internal',
        content: 'mutable-v2',
      },
      stackEnv,
    );
    const rowAfter = await readSnapshot(TENANT_A, snapshotV1.snapshotId, stackEnv);
    expect(rowBefore?.['rendered_sha256']).toBe(sha256Hex(canonicalV1));
    expect(rowAfter).toEqual(rowBefore);
    const versions = rowAfter?.['item_versions'] as Array<Record<string, unknown>>;
    expect(versions[0]?.['itemVersion']).toBe(1);
    expect(versions[0]?.['sha256']).not.toBe(sha256Hex('mutable-v2'));
  }, 60_000);
});
