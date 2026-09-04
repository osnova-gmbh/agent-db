import { describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  CHECKPOINT,
  PRIOR_EXEC,
  baseClaimResource,
  checkpointCommitment,
} from './claim-resource.helpers.ts';

function manifestItem(position: number, itemId = '50505050-5050-4505-8505-505050505050') {
  return {
    itemId,
    itemVersion: 1,
    authorityClass: 'evidence' as const,
    position,
  };
}

function claimWithManifest(items: ReturnType<typeof manifestItem>[], itemCount = items.length) {
  const base = baseClaimResource('run');
  return {
    ...base,
    context: {
      ...base.context,
      manifest: {
        ...base.context.manifest,
        itemCount,
        items,
      },
    },
  };
}

describe('ClaimResource context contract (WS3-T01)', () => {
  it('rejects manifest position 0', () => {
    expect(() => parseClaimResource(claimWithManifest([manifestItem(0)]))).toThrow(
      /validation_failed/,
    );
  });

  it('rejects manifest position gaps', () => {
    expect(() =>
      parseClaimResource(
        claimWithManifest([
          manifestItem(1),
          manifestItem(3, '60606060-6060-4606-8606-606060606060'),
        ]),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects duplicate manifest positions', () => {
    expect(() =>
      parseClaimResource(
        claimWithManifest([
          manifestItem(1),
          manifestItem(1, '60606060-6060-4606-8606-606060606060'),
        ]),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects out-of-order manifest items even when positions form a sorted set', () => {
    expect(() =>
      parseClaimResource(
        claimWithManifest([
          manifestItem(2),
          manifestItem(1, '60606060-6060-4606-8606-606060606060'),
        ]),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects manifest itemCount drift', () => {
    const base = baseClaimResource('run');
    expect(() =>
      parseClaimResource({
        ...base,
        context: {
          ...base.context,
          manifest: {
            ...base.context.manifest,
            itemCount: 2,
          },
        },
      }),
    ).toThrow(/validation_failed/);
  });

  it('rejects snapshot-manifest and item-version drift', () => {
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        context: {
          ...baseClaimResource('run').context,
          snapshot: {
            ...baseClaimResource('run').context.snapshot,
            manifestId: '00000000-0000-4000-8000-000000000099',
          },
        },
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        context: {
          ...baseClaimResource('run').context,
          snapshot: {
            ...baseClaimResource('run').context.snapshot,
            delivery: { inlineUtf8: 'compiled context' },
            sha256: 'f'.repeat(64),
          },
        },
      }),
    ).toThrow(/validation_failed/);
  });

  it('requires resume delivery and full checkpoint commitment', () => {
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('task'),
        resume: {
          ...checkpointCommitment,
          checkpointId: CHECKPOINT,
          checkpointFormat: 'agentdb.checkpoint.v1',
          priorExecutionId: PRIOR_EXEC,
        },
      }),
    ).toThrow(/validation_failed/);
    const claim = parseClaimResource(baseClaimResource('task', { resume: true }));
    expect(claim.resume?.delivery).toBeDefined();
    expect(claim.resume?.artifactId).toBe(checkpointCommitment.artifactId);
  });
});
