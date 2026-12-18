import { createHash } from 'node:crypto';
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';

export interface MerkleEventLeaf {
  readonly seq: string;
  readonly eventId: string;
  readonly payloadSha256: Buffer;
}

export interface SealedMerkleBatchRow {
  readonly batchId: string;
  readonly tenantId: string | null;
  readonly firstSeq: string;
  readonly lastSeq: string;
  readonly eventCount: number;
  readonly merkleRootHex: string;
  readonly previousBatchRootHex: string | null;
  readonly sealedAt: string;
}

const LEAF_PREFIX = Buffer.from([0x00]);
const NODE_PREFIX = Buffer.from([0x01]);

function uuidToBytes(id: string): Buffer {
  const hex = id.replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) {
    throw new CommandError('validation_failed', 'invalid uuid for merkle leaf');
  }
  return Buffer.from(hex, 'hex');
}

function seqToUint64Be(seq: string): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(seq));
  return buf;
}

export function computeEventLeafHash(leaf: MerkleEventLeaf): Buffer {
  return createHash('sha256')
    .update(LEAF_PREFIX)
    .update(seqToUint64Be(leaf.seq))
    .update(uuidToBytes(leaf.eventId))
    .update(leaf.payloadSha256)
    .digest();
}

export function computeMerkleRoot(leaves: readonly MerkleEventLeaf[]): Buffer {
  if (leaves.length === 0) {
    throw new CommandError('validation_failed', 'cannot compute merkle root over empty batch');
  }
  let level: Buffer[] = leaves.map(computeEventLeafHash);
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1] ?? left;
      next.push(createHash('sha256').update(NODE_PREFIX).update(left).update(right).digest());
    }
    level = next;
  }
  return level[0]!;
}

interface UnsealedEventRow extends Record<string, unknown> {
  seq: string;
  tenant_id: string;
  event_id: string;
  payload_sha256: Buffer;
}

interface InsertedBatchRow extends Record<string, unknown> {
  batch_id: string;
  tenant_id: string | null;
  first_seq: string;
  last_seq: string;
  event_count: number;
  merkle_root: Buffer;
  previous_batch_root: Buffer | null;
  sealed_at: Date | string;
}

/**
 * Seals pending unsealed `core.events` rows into immutable per-tenant `core.event_merkle_batches`.
 * Must run inside a transaction with `agentdb.scope = 'platform'` (or tenant scope for a single tenant).
 * Uses non-blocking per-tenant `pg_try_advisory_xact_lock` + `FOR UPDATE SKIP LOCKED` so concurrent
 * coordinator instances never race on `previous_batch_root` or double-seal the same `seq`.
 */
export async function sealPendingEventBatches(
  client: SqlClient,
  options: { readonly maxEventsPerTenant?: number; readonly maxTenants?: number } = {},
): Promise<SealedMerkleBatchRow[]> {
  const maxEventsPerTenant = Math.max(1, Math.min(4096, options.maxEventsPerTenant ?? 512));
  const maxTenants = Math.max(1, Math.min(256, options.maxTenants ?? 64));

  const tenants = await queryRows<{ tenant_id: string }>(
    client,
    `SELECT DISTINCT tenant_id
       FROM core.events
      WHERE merkle_batch_id IS NULL
      LIMIT $1`,
    [maxTenants],
  );
  if (tenants.length === 0) return [];

  const sealed: SealedMerkleBatchRow[] = [];

  for (const { tenant_id: tenantId } of tenants) {
    const lockRow = await queryOne<{ locked: boolean }>(
      client,
      `SELECT pg_try_advisory_xact_lock(hashtextextended('agentdb:merkle:' || $1, 0)) AS locked`,
      [tenantId],
    );
    if (!lockRow?.locked) continue;

    const events = await queryRows<UnsealedEventRow>(
      client,
      `SELECT seq::text AS seq, tenant_id, event_id, payload_sha256
         FROM core.events
        WHERE tenant_id = $1::uuid
          AND merkle_batch_id IS NULL
        ORDER BY seq ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED`,
      [tenantId, maxEventsPerTenant],
    );
    if (events.length === 0) continue;

    const prevBatch = await queryOne<{ merkle_root: Buffer }>(
      client,
      `SELECT merkle_root
         FROM core.event_merkle_batches
        WHERE tenant_id = $1::uuid
        ORDER BY batch_id DESC
        LIMIT 1`,
      [tenantId],
    );

    const leaves: MerkleEventLeaf[] = events.map((ev) => ({
      seq: ev.seq,
      eventId: ev.event_id,
      payloadSha256: ev.payload_sha256,
    }));
    const merkleRoot = computeMerkleRoot(leaves);
    const firstSeq = events[0]!.seq;
    const lastSeq = events[events.length - 1]!.seq;
    const seqs = events.map((ev) => ev.seq);

    const inserted = await queryOne<InsertedBatchRow>(
      client,
      `INSERT INTO core.event_merkle_batches (
         tenant_id, first_seq, last_seq, event_count, merkle_root, previous_batch_root
       ) VALUES (
         $1::uuid, $2::bigint, $3::bigint, $4, $5, $6
       )
       RETURNING batch_id::text AS batch_id, tenant_id, first_seq::text AS first_seq,
                 last_seq::text AS last_seq, event_count, merkle_root, previous_batch_root, sealed_at`,
      [tenantId, firstSeq, lastSeq, events.length, merkleRoot, prevBatch?.merkle_root ?? null],
    );
    if (!inserted) {
      throw new CommandError('internal_error', 'failed to insert core.event_merkle_batches row');
    }

    await queryOne(
      client,
      `UPDATE core.events
          SET merkle_batch_id = $1::bigint
        WHERE seq = ANY($2::bigint[])
          AND merkle_batch_id IS NULL`,
      [inserted.batch_id, seqs],
    );

    sealed.push({
      batchId: inserted.batch_id,
      tenantId: inserted.tenant_id,
      firstSeq: inserted.first_seq,
      lastSeq: inserted.last_seq,
      eventCount: Number(inserted.event_count),
      merkleRootHex: inserted.merkle_root.toString('hex'),
      previousBatchRootHex: inserted.previous_batch_root
        ? inserted.previous_batch_root.toString('hex')
        : null,
      sealedAt:
        inserted.sealed_at instanceof Date
          ? inserted.sealed_at.toISOString()
          : new Date(inserted.sealed_at).toISOString(),
    });
  }

  return sealed;
}
