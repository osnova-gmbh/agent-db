import { describe, expect, it } from 'vitest';
import {
  assertMigrationsReserved,
  coreMigrationSlots,
  nextFreeBlock,
  readSlotRegistry,
  validateSlotRegistry,
} from '../../scripts/migration-slots.mjs';

const registry = () => ({
  formatVersion: 1,
  blockSize: 10,
  closedThrough: 228,
  blocks: [
    { first: 230, last: 239, work: 'first-work', owner: 'team-a', reservedAt: '2026-12-08' },
    { first: 240, last: 249, work: 'second-work', owner: 'team-b', reservedAt: '2026-12-09' },
  ],
});

describe('core migration slot registry', () => {
  it('covers every committed core migration above the closed release range', () => {
    const committed = readSlotRegistry();
    expect(() => assertMigrationsReserved(committed, coreMigrationSlots())).not.toThrow();
    const { blocks } = validateSlotRegistry(committed);
    expect(blocks.map((block) => [block.first, block.last, block.work])).toEqual([
      [229, 229, 'message-trace-context'],
      [230, 239, 'module-platform-contract'],
      [240, 249, 'message-spend-budgets'],
      [250, 259, 'message-rls-per-statement'],
      [260, 269, 'message-batched-outbox'],
      [270, 279, 'action-dead-attempt-release'],
      [280, 289, 'message-claim-contention'],
      [290, 299, 'message-postgres-cpu'],
      [300, 309, 'tenant-request-switch'],
      [310, 319, 'tenant-purge'],
      [320, 329, 'tenant-bound-workers'],
      [340, 349, 'message-admission-cost'],
      [350, 359, 'tenant-purge-domain-schemas'],
      [360, 369, 'invoice-retry'],
      [370, 379, 'invoice-attention'],
      [380, 389, 'invoice-review'],
      [390, 399, 'invoice-release'],
    ]);
  });

  it('rejects overlapping blocks', () => {
    const overlapping = registry();
    overlapping.blocks.push({
      first: 245,
      last: 254,
      work: 'third-work',
      owner: 'team-c',
      reservedAt: '2026-12-10',
    });
    expect(() => validateSlotRegistry(overlapping)).toThrow(/overlap/);
  });

  it('rejects a migration above the closed range that lies outside every block', () => {
    expect(() => assertMigrationsReserved(registry(), [1, 228, 230, 249])).not.toThrow();
    expect(() => assertMigrationsReserved(registry(), [229])).toThrow(/outside every reserved/);
    expect(() => assertMigrationsReserved(registry(), [250])).toThrow(/outside every reserved/);
  });

  it('requires ten-slot blocks above the closed range unless an exception is recorded', () => {
    const short = registry();
    short.blocks[0] = { ...short.blocks[0]!, last: 234 };
    expect(() => validateSlotRegistry(short)).toThrow(/exactly 10/);
    const inClosed = registry();
    inClosed.blocks.push({
      first: 220,
      last: 229,
      work: 'late-work',
      owner: 'team-c',
      reservedAt: '2026-12-10',
    });
    expect(() => validateSlotRegistry(inClosed)).toThrow(/closed release range/);
    expect(() => validateSlotRegistry({ ...registry(), extra: true })).toThrow(/unexpected/);
  });

  it('reserves the next aligned free block', () => {
    expect(nextFreeBlock(registry())).toEqual({ first: 250, last: 259 });
    expect(nextFreeBlock({ ...registry(), blocks: [] })).toEqual({ first: 230, last: 239 });
    expect(nextFreeBlock(readSlotRegistry())).toEqual({ first: 360, last: 369 });
  });
});
