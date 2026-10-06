import { bindBaselineEnv } from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  seedFinalizedArtifact,
  seedHashOnlyArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  compileCanonicalUtf8,
  CONFIG_DIGEST,
  createCompiledContextExactEnv,
  createContextItem,
  createManifest,
  ownerQuery,
  recordCompiledContextExact,
  REDACTION_DIGEST,
  sha256Hex,
  TENANT_A,
  TENANT_B,
  withTenantRequest,
} from './compiled-context-exact.helpers.ts';
import {
  startCompiledContextExactStack,
  stopCompiledContextExactStack,
} from './compiled-context-exact.stack.ts';

const stackEnv = createCompiledContextExactEnv('rej', 55788);
const owner = (text: string, values?: unknown[]) => ownerQuery(text, values, stackEnv);

describe('compiled context exact rejections', () => {
  let pilot: PilotDatabase | undefined;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(stackEnv);
    await startCompiledContextExactStack(stackEnv, pilot);
  }, 240_000);

  afterAll(async () => {
    await stopCompiledContextExactStack(stackEnv, pilot);
  }, 120_000);

  async function expectRecordFailure(input: {
    manifestId: string;
    renderedArtifactId: string;
    renderedSha256: string;
    itemVersions: unknown[];
    executionId?: string;
    redactionResult?: unknown;
    policyBindingVersions?: unknown[];
    idempotencyKey?: string;
    requestHash?: Buffer;
  }) {
    await expect(recordCompiledContextExact(TENANT_A, input, stackEnv)).rejects.toThrow();
  }

  it('rejects hash-only artifacts, item-version drift, and missing manifest', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'evidence',
        provenance: 'seed',
        classification: 'internal',
        content: 'reject me',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const rendered = compileCanonicalUtf8([
      { authorityClass: 'evidence', provenance: 'seed', content: 'reject me' },
    ]);
    const hashOnlySha = sha256Hex('hash-only-rendered');
    const hashOnlyId = await seedHashOnlyArtifact(owner, TENANT_A, hashOnlySha);
    const itemVersions = [
      {
        itemId: item.itemId,
        itemVersion: 1,
        authorityClass: 'evidence',
        sha256: String(item.body['sha256']),
      },
    ];
    await expectRecordFailure({
      manifestId: manifest.manifestId,
      renderedArtifactId: hashOnlyId,
      renderedSha256: hashOnlySha,
      itemVersions,
    });
    const finalized = await seedFinalizedArtifact(owner, TENANT_A, {
      sha256: sha256Hex(rendered),
      byteLength: Buffer.byteLength(rendered, 'utf8'),
      mediaType: 'text/plain; charset=utf-8',
      classification: 'internal',
    });
    await expectRecordFailure({
      manifestId: manifest.manifestId,
      renderedArtifactId: finalized.artifactId,
      renderedSha256: finalized.sha256,
      itemVersions: [{ ...itemVersions[0], sha256: 'c'.repeat(64) }],
    });
    await expectRecordFailure({
      manifestId: randomUUID(),
      renderedArtifactId: finalized.artifactId,
      renderedSha256: finalized.sha256,
      itemVersions,
    });
  }, 60_000);

  it('rejects cross-tenant artifacts and unknown executions', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'evidence',
        provenance: 'iso',
        classification: 'internal',
        content: 'iso',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const otherArt = await seedFinalizedArtifact(owner, TENANT_B, {
      sha256: sha256Hex('other-tenant-rendered'),
      byteLength: 24,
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
    await expectRecordFailure({
      manifestId: manifest.manifestId,
      renderedArtifactId: otherArt.artifactId,
      renderedSha256: otherArt.sha256,
      itemVersions,
    });
    const ownArt = await seedFinalizedArtifact(owner, TENANT_A, {
      sha256: sha256Hex('own-rendered'),
      byteLength: 12,
      mediaType: 'text/plain; charset=utf-8',
      classification: 'internal',
    });
    await expect(
      withTenantRequest(
        TENANT_A,
        async (client) => {
          await client.query(
            `SELECT core.cmd_record_compiled_context(
               $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 1, 1, $6, 1,
               $7::jsonb, $8::jsonb, NULL, NULL, 0, $9::jsonb, $10, $11
             )`,
            [
              manifest.manifestId,
              randomUUID(),
              randomUUID(),
              ownArt.artifactId,
              ownArt.sha256,
              CONFIG_DIGEST,
              JSON.stringify({ redactedFieldCount: 0, digest: REDACTION_DIGEST }),
              JSON.stringify([]),
              JSON.stringify(itemVersions),
              'bad-exec',
              Buffer.from('bad-exec'),
            ],
          );
        },
        stackEnv,
      ),
    ).rejects.toThrow();
  }, 60_000);

  it('rejects shallow or drifted JSON contract payloads in SQL', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'evidence',
        provenance: 'json',
        classification: 'internal',
        content: 'json guard',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const rendered = 'json guard';
    const art = await seedFinalizedArtifact(owner, TENANT_A, {
      sha256: sha256Hex(rendered),
      byteLength: Buffer.byteLength(rendered, 'utf8'),
      mediaType: 'text/plain; charset=utf-8',
      classification: 'internal',
    });
    const base = {
      manifestId: manifest.manifestId,
      renderedArtifactId: art.artifactId,
      renderedSha256: art.sha256,
      itemVersions: [
        {
          itemId: item.itemId,
          itemVersion: 1,
          authorityClass: 'evidence',
          sha256: String(item.body['sha256']),
        },
      ],
    };
    await expectRecordFailure({
      ...base,
      redactionResult: { redactedFieldCount: 0 },
    });
    await expectRecordFailure({
      ...base,
      redactionResult: { redactedFieldCount: 0, digest: REDACTION_DIGEST, extra: true },
    });
    await expectRecordFailure({
      ...base,
      policyBindingVersions: [{ policyKey: 'default', policyVersion: 1, extra: true }],
    });
    await expectRecordFailure({
      ...base,
      policyBindingVersions: [{ policyKey: 'default', policyVersion: 1, bindingKey: 'slot' }],
    });
    await expectRecordFailure({
      ...base,
      policyBindingVersions: [{ policyKey: 'default', policyVersion: 1, bindingVersion: 2 }],
    });
    await expectRecordFailure({
      ...base,
      itemVersions: [
        {
          itemId: item.itemId,
          itemVersion: 1,
          authorityClass: 'evidence',
          sha256: String(item.body['sha256']),
          extra: true,
        },
      ],
    });
  }, 60_000);
});
