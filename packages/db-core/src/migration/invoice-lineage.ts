import { createHash } from 'node:crypto';
import { discoverMigrations, type DiscoveredMigration } from './discover.js';
import { MigrationInputError } from './errors.js';
import type { AppliedMigration } from './runner.js';

const firstInvoiceMigration = '000200__review_checkpoint_requeue';
const lastCommonMigration = 199;
const lastCanonicalBridgeSource = 215;
const lastInvoiceMigration = 229;
const firstLegacyBridgeMigration = 259;
const firstSharedMigration = 390;
// Pin the intervening main slots so a later gap fill cannot shift ledger identities.
const mainSlots = [
  217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 240, 250, 260, 270, 280,
  290, 291, 292, 293, 300, 310, 320, 321, 322, 340, 341, 350, 351,
];
// SHA-256 of the ordered [identity, normalized SQL digest] pairs from release 43d2c798.
const invoiceHistoryDigest = 'cbad8b45c3001f795ee7c73c6a8017c3f8653b2782d872e0e7f4a1955fb72567';

export function selectMigrationLineage(
  root: string,
  canonical: DiscoveredMigration[],
  applied: AppliedMigration[],
): DiscoveredMigration[] {
  if (!applied.some(({ identity }) => identity === firstInvoiceMigration)) {
    return canonical;
  }

  const legacy = discoverMigrations(root, 'core-legacy-invoice');
  const history = legacy.filter(({ sequence }) => sequence <= lastInvoiceMigration);
  const digest = createHash('sha256')
    .update(JSON.stringify(history.map(({ identity, digest }) => [identity, digest])))
    .digest('hex');
  if (digest !== invoiceHistoryDigest) {
    throw new MigrationInputError(
      'CHECKSUM',
      'archived invoice migration history differs from its release',
    );
  }
  const bridge = legacy.slice(history.length);
  const sources = canonical.filter(
    ({ sequence }) => sequence > lastCommonMigration && sequence <= lastCanonicalBridgeSource,
  );
  if (
    bridge.length !== sources.length ||
    bridge.some(
      ({ sequence, slug, digest }, index) =>
        sequence !== firstLegacyBridgeMigration + index ||
        slug !== sources[index]?.slug ||
        digest !== sources[index]?.digest,
    ) ||
    !canonical.some(({ sequence }) => sequence === firstSharedMigration)
  ) {
    throw new MigrationInputError(
      'CONFIG',
      'invoice migration bridge is incomplete or differs from its canonical sources',
    );
  }
  return [
    ...canonical.filter(({ sequence }) => sequence <= lastCommonMigration),
    ...history,
    ...bridge,
    ...mainSlots.map((slot, index) => {
      const source = canonical.find(({ sequence }) => sequence === slot);
      if (!source) throw new MigrationInputError('CONFIG', 'missing invoice bridge source ' + slot);
      const sequence = 275 + index;
      const identity = String(sequence).padStart(6, '0') + '__' + source.slug;
      return { ...source, identity, sequence, filename: identity + '.sql' };
    }),
    ...canonical.filter(({ sequence }) => sequence >= firstSharedMigration),
  ];
}
