import { bindBaselineEnv } from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFinalizedArtifact } from './artifact-finalize-required.helpers.ts';
import {
  createCompiledContextExactEnv,
  createContextItem,
  createManifest,
  ownerQuery,
  recordCompiledContextExact,
  sha256Hex,
  TENANT_A,
} from './compiled-context-exact.helpers.ts';
import {
  startCompiledContextExactStack,
  stopCompiledContextExactStack,
} from './compiled-context-exact.stack.ts';

const stackEnv = createCompiledContextExactEnv('idem', 55791);
const owner = (text: string, values?: unknown[]) => ownerQuery(text, values, stackEnv);

describe('compiled context exact idempotency', () => {
  let pilot: PilotDatabase | undefined;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(stackEnv);
    await startCompiledContextExactStack(stackEnv, pilot);
  }, 240_000);

  afterAll(async () => {
    await stopCompiledContextExactStack(stackEnv, pilot);
  }, 120_000);

  it('replays the same payload and conflicts on different artifact/hash', async () => {
    const rendered = `idempotent-${Date.now()}`;
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'evidence',
        provenance: 'idem',
        classification: 'internal',
        content: rendered,
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const art = await seedFinalizedArtifact(owner, TENANT_A, {
      sha256: sha256Hex(rendered),
      byteLength: Buffer.byteLength(rendered, 'utf8'),
      mediaType: 'text/plain; charset=utf-8',
      classification: 'internal',
    });
    const itemVersions = [
      {
        itemId: item.itemId,
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: String(item.body['sha256']),
      },
    ];
    const snapshotId = randomUUID();
    const idempotencyKey = `ws5-idem-${snapshotId}`;
    const requestHash = createHash('sha256').update(idempotencyKey, 'utf8').digest();
    const first = await recordCompiledContextExact(
      TENANT_A,
      {
        manifestId: manifest.manifestId,
        snapshotId,
        renderedArtifactId: art.artifactId,
        renderedSha256: art.sha256,
        itemVersions,
        idempotencyKey,
        requestHash,
      },
      stackEnv,
    );
    const replay = await recordCompiledContextExact(
      TENANT_A,
      {
        manifestId: manifest.manifestId,
        snapshotId: randomUUID(),
        renderedArtifactId: art.artifactId,
        renderedSha256: art.sha256,
        itemVersions,
        idempotencyKey,
        requestHash,
      },
      stackEnv,
    );
    expect(replay.body).toEqual(first.body);
    const otherArt = await seedFinalizedArtifact(owner, TENANT_A, {
      sha256: sha256Hex('other-idem-bytes'),
      byteLength: 16,
      mediaType: 'text/plain; charset=utf-8',
      classification: 'internal',
    });
    const conflictHash = createHash('sha256')
      .update(`${idempotencyKey}:other-artifact`, 'utf8')
      .digest();
    await expect(
      recordCompiledContextExact(
        TENANT_A,
        {
          manifestId: manifest.manifestId,
          snapshotId: randomUUID(),
          renderedArtifactId: otherArt.artifactId,
          renderedSha256: otherArt.sha256,
          itemVersions,
          idempotencyKey,
          requestHash: conflictHash,
        },
        stackEnv,
      ),
    ).rejects.toThrow(/idempotency_conflict/);
  }, 60_000);
});
