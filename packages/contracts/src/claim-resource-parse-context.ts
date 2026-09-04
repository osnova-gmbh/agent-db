import type {
  ClaimContextDelivery,
  ClaimContextManifest,
  ClaimContextManifestItem,
  ClaimContextSnapshot,
  ClaimContextSnapshotItemVersion,
  ClaimContextSnapshotProvenance,
} from './claim-resource-types.js';
import { CLAIM_RESOURCE_LIMITS } from './claim-resource-types.js';
import {
  parseClaimArtifactCommitment,
  parseClaimDeliverableContent,
} from './claim-resource-parse-commitment.js';
import {
  asRecord,
  assertExactKeys,
  requireNonNegativeInt,
  requirePositiveInt,
  requireString,
  requireUuid,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';
import { requireExactEnum } from './signal-exact-string.js';

const AUTHORITY_CLASSES = new Set<ClaimContextManifestItem['authorityClass']>([
  'typed_state',
  'command_guards',
  'user_request',
  'evidence',
  'preferences',
  'summaries',
]);

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

function parseManifestItem(value: unknown): ClaimContextManifestItem {
  const record = asRecord(value);
  assertExactKeys(record, ['itemId', 'itemVersion', 'authorityClass', 'position']);
  const position = requirePositiveInt(record, 'position');
  return {
    itemId: requireUuid(record, 'itemId'),
    itemVersion: requireVersionInt(record, 'itemVersion'),
    authorityClass: requireExactEnum(record, 'authorityClass', AUTHORITY_CLASSES),
    position,
  };
}

function assertManifestPositions(items: readonly ClaimContextManifestItem[]): void {
  if (items.length === 0) return;
  const seen = new Set<number>();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!;
    if (item.position !== index + 1) throw new Error('validation_failed');
    if (seen.has(item.position)) throw new Error('validation_failed');
    seen.add(item.position);
  }
}

function parseSnapshotItemVersion(value: unknown): ClaimContextSnapshotItemVersion {
  const record = asRecord(value);
  assertExactKeys(record, ['itemId', 'itemVersion', 'authorityClass', 'sha256']);
  return {
    itemId: requireUuid(record, 'itemId'),
    itemVersion: requireVersionInt(record, 'itemVersion'),
    authorityClass: requireExactEnum(record, 'authorityClass', AUTHORITY_CLASSES),
    sha256: requireSha256(record, 'sha256'),
  };
}

function parseContextManifest(value: unknown): ClaimContextManifest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'manifestId',
    'maxClassification',
    'classificationRegistryVersion',
    'itemCount',
    'byteLength',
    'items',
  ]);
  const itemsRaw = record['items'];
  if (!Array.isArray(itemsRaw) || itemsRaw.length > CLAIM_RESOURCE_LIMITS.maxManifestItems) {
    throw new Error('validation_failed');
  }
  const items = itemsRaw.map(parseManifestItem);
  const itemCount = requireNonNegativeInt(record, 'itemCount');
  if (itemCount !== items.length) throw new Error('validation_failed');
  assertManifestPositions(items);
  return {
    manifestId: requireUuid(record, 'manifestId'),
    maxClassification: requireExactEnum(
      record,
      'maxClassification',
      new Set(['public', 'internal', 'confidential', 'restricted']),
    ),
    classificationRegistryVersion: requireVersionInt(record, 'classificationRegistryVersion'),
    itemCount,
    byteLength: requireNonNegativeInt(record, 'byteLength'),
    items,
  };
}

function parseSnapshotProvenance(value: unknown): ClaimContextSnapshotProvenance {
  const record = asRecord(value);
  assertExactKeys(record, [
    'compilerVersion',
    'configurationDigest',
    'redactionPolicyVersion',
    'modelId',
    'tokenizerId',
  ]);
  const provenance: ClaimContextSnapshotProvenance = {
    compilerVersion: requireVersionInt(record, 'compilerVersion'),
    configurationDigest: requireSha256(record, 'configurationDigest'),
    redactionPolicyVersion: requireVersionInt(record, 'redactionPolicyVersion'),
  };
  if (record['modelId'] !== undefined) {
    provenance.modelId = requireString(record, 'modelId', CLAIM_RESOURCE_LIMITS.maxModelIdLength);
  }
  if (record['tokenizerId'] !== undefined) {
    provenance.tokenizerId = requireString(
      record,
      'tokenizerId',
      CLAIM_RESOURCE_LIMITS.maxModelIdLength,
    );
  }
  return provenance;
}

function assertSnapshotItemParity(
  manifest: ClaimContextManifest,
  itemVersions: readonly ClaimContextSnapshotItemVersion[],
): void {
  if (itemVersions.length !== manifest.items.length) throw new Error('validation_failed');
  const seen = new Set<string>();
  for (let index = 0; index < manifest.items.length; index += 1) {
    const manifestItem = manifest.items[index]!;
    const snapshotItem = itemVersions[index]!;
    if (
      manifestItem.itemId !== snapshotItem.itemId ||
      manifestItem.itemVersion !== snapshotItem.itemVersion ||
      manifestItem.authorityClass !== snapshotItem.authorityClass
    ) {
      throw new Error('validation_failed');
    }
    const key = `${snapshotItem.itemId}:${snapshotItem.itemVersion}:${snapshotItem.authorityClass}`;
    if (seen.has(key)) throw new Error('validation_failed');
    seen.add(key);
  }
}

function parseContextSnapshot(
  value: unknown,
  manifest: ClaimContextManifest,
): ClaimContextSnapshot {
  const record = asRecord(value);
  assertExactKeys(record, [
    'artifactId',
    'sha256',
    'byteLength',
    'mediaType',
    'classification',
    'classificationRegistryVersion',
    'snapshotId',
    'manifestId',
    'provenance',
    'delivery',
    'itemVersions',
  ]);
  const commitment = parseClaimArtifactCommitment({
    artifactId: record['artifactId'],
    sha256: record['sha256'],
    byteLength: record['byteLength'],
    mediaType: record['mediaType'],
    classification: record['classification'],
    classificationRegistryVersion: record['classificationRegistryVersion'],
  });
  const snapshotId = requireUuid(record, 'snapshotId');
  const manifestId = requireUuid(record, 'manifestId');
  if (manifestId !== manifest.manifestId) throw new Error('validation_failed');
  const itemVersionsRaw = record['itemVersions'];
  if (
    !Array.isArray(itemVersionsRaw) ||
    itemVersionsRaw.length > CLAIM_RESOURCE_LIMITS.maxSnapshotItemVersions
  ) {
    throw new Error('validation_failed');
  }
  const itemVersions = itemVersionsRaw.map(parseSnapshotItemVersion);
  assertSnapshotItemParity(manifest, itemVersions);
  const delivery = parseClaimDeliverableContent(record['delivery'], commitment);
  return {
    ...commitment,
    snapshotId,
    manifestId,
    provenance: parseSnapshotProvenance(record['provenance']),
    delivery,
    itemVersions,
  };
}

export function parseClaimContextDelivery(value: unknown): ClaimContextDelivery {
  const record = asRecord(value);
  assertExactKeys(record, ['manifest', 'snapshot']);
  const manifest = parseContextManifest(record['manifest']);
  const snapshot = parseContextSnapshot(record['snapshot'], manifest);
  return { manifest, snapshot };
}
