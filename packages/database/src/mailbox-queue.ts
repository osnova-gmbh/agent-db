import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiMailboxQueuePort, ApiTransactionalQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/application';
import { CommandError, queryOne } from './sql.js';
import {
  assertOriginalDeadline,
  lockedQueueDeadline,
  withQueueTransaction,
} from './queue-delivery/transaction.js';
import { admitQueueWorkInTransaction } from './queue-delivery/admission.js';

function key(raw: string): string {
  return `mailbox-${createHash('sha256').update(raw).digest('hex')}`;
}

function stableSourceId(tenantId: string, source: string): string {
  const hash = createHash('sha256').update(`${tenantId}:${source}`).digest();
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50;
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function tenant(identity: RequestIdentity): string {
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new CommandError('permission_denied', 'tenant mailbox source');
  }
  return identity.tenantId;
}

async function serializeKey(
  client: import('pg').PoolClient,
  identity: RequestIdentity,
  sourceId: string,
  operation: string,
  idempotencyKey: string,
): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    `${identity.tenantId}:${identity.principalId}:${sourceId}:${operation}:${idempotencyKey}`,
  ]);
}

function digest(input: unknown): Buffer {
  return createHash('sha256').update(JSON.stringify(input)).digest();
}

export function createApiMailboxQueue(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
): ApiMailboxQueuePort {
  return {
    capability: 'api-mailbox-queue',
    async register(identity, input, idempotencyKey) {
      const tenantId = tenant(identity);
      const sourceId = stableSourceId(tenantId, input.source);
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const row = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.register_mailbox_queue_source($1::uuid,$2,$3,$4,$5::uuid,$6,$7)
            AS result`,
          [
            sourceId,
            input.source,
            input.namespace,
            input.checkpointKey,
            input.scannerPrincipalId,
            key(idempotencyKey),
            digest({ contract: 'mailbox-register-v1', input }),
          ],
        );
        if (!row?.result) throw new CommandError('not_found', 'mailbox source');
        const scanQueue = String(row.result['scanQueue']);
        const attachmentQueue = String(row.result['attachmentQueue']);
        await queue.ensureQueue(scanQueue);
        await queue.ensureQueue(attachmentQueue);
        if (row.result['created'] === true) {
          const payload = { tenantId, sourceId, kind: 'scan' };
          await queue.schedule(scanQueue, '*/5 * * * *', payload, sourceId, db);
          await queue.send(scanQueue, payload, { retryLimit: 3, retryDelay: 60 }, db);
        }
        return Object.fromEntries(
          Object.entries(row.result).filter(([name]) => name !== 'created'),
        );
      });
    },
    async claim(identity, sourceId, kind, idempotencyKey) {
      tenant(identity);
      const requestKey = key(idempotencyKey);
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        await serializeKey(client, identity, sourceId, `${kind}:claim`, requestKey);
        const replay = await queryOne<{ result: Record<string, unknown> | null }>(
          client,
          'SELECT core.mailbox_replay_claim($1::uuid,$2,$3) AS result',
          [sourceId, kind, requestKey],
        );
        if (replay?.result) return replay.result;
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.mailbox_queue_name($1::uuid,$2) AS name',
          [sourceId, kind],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'mailbox queue');
        await queue.ensureQueue(named.name);
        const job = await queue.fetch(named.name, db);
        if (!job) return undefined;
        const deadline = await lockedQueueDeadline(client, named.name, job.id, job.retryCount);
        if (kind === 'scan') {
          const cadence = await queryOne<{ result: { due: boolean; notBefore: string | null } }>(
            client,
            'SELECT core.mailbox_scan_cadence($1::uuid) AS result',
            [sourceId],
          );
          if (cadence?.result.due === false) {
            if ((await queue.complete(named.name, job.id, db)) !== 1) {
              throw new CommandError('stale_attempt', 'scan cadence acknowledgement');
            }
            if (!cadence.result.notBefore) {
              throw new CommandError('validation_failed', 'scan cadence deadline');
            }
            await queue.send(
              named.name,
              { tenantId: identity.tenantId, sourceId, kind: 'scan' },
              { retryLimit: 3, retryDelay: 60, startAfter: cadence.result.notBefore },
              db,
            );
            await assertOriginalDeadline(client, deadline);
            return undefined;
          }
        }
        const claim = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.mailbox_claim_delivery($1::uuid,$2,$3::uuid,$4::integer,$5)
            AS result`,
          [sourceId, kind, job.id, job.retryCount, requestKey],
        );
        await assertOriginalDeadline(client, deadline);
        if (!claim?.result) throw new CommandError('not_found', 'mailbox claim');
        return claim.result;
      });
    },
    async heartbeat(identity, sourceId, kind, jobId, deliveryGeneration) {
      tenant(identity);
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.mailbox_queue_name($1::uuid,$2) AS name',
          [sourceId, kind],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'mailbox queue');
        const deadline = await lockedQueueDeadline(client, named.name, jobId, deliveryGeneration);
        await client.query(
          `SELECT core.mailbox_claim_owner(
          $1::uuid,$2,$3::uuid,$4::integer)`,
          [sourceId, kind, jobId, deliveryGeneration],
        );
        if ((await queue.touch(named.name, jobId, db)) !== 1) {
          throw new CommandError('stale_attempt', 'mailbox heartbeat');
        }
        await assertOriginalDeadline(client, deadline);
        return { jobId, deliveryGeneration };
      });
    },
    async completeScan(identity, sourceId, input, idempotencyKey) {
      tenant(identity);
      const requestKey = key(idempotencyKey);
      const hash = digest({ contract: 'mailbox-scan-v1', sourceId, input });
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        await serializeKey(client, identity, sourceId, 'scan:complete', requestKey);
        const replay = await queryOne<{ result: Record<string, unknown> | null }>(
          client,
          'SELECT core.mailbox_replay_result($1::uuid,$2,$3,$4) AS result',
          [sourceId, 'scan', requestKey, hash],
        );
        if (replay?.result) return replay.result;
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.mailbox_queue_name($1::uuid,$2) AS name',
          [sourceId, 'scan'],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'mailbox queue');
        const deadline = await lockedQueueDeadline(
          client,
          named.name,
          input.jobId,
          input.deliveryGeneration,
        );
        const checkpoint = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.mailbox_advance_scan_checkpoint(
            $1::uuid,$2::uuid,$3::integer,$4::integer,$5::jsonb) AS result`,
          [
            sourceId,
            input.jobId,
            input.deliveryGeneration,
            input.expectedVersion,
            JSON.stringify(input.state),
          ],
        );
        if (!checkpoint?.result) throw new CommandError('not_found', 'mailbox checkpoint');
        const attachmentQueue = named.name.replace('.scan.', '.attachment.');
        await queue.ensureQueue(attachmentQueue);
        let queued = 0;
        for (const attachment of input.attachments) {
          const existing = await queryOne<{ result: unknown | null }>(
            client,
            `SELECT core.mailbox_existing_attachment($1::uuid,$2,$3,$4) AS result`,
            [sourceId, attachment.eventId, attachment.messageId, attachment.attachmentRef],
          );
          if (existing?.result) continue;
          const jobId = await queue.send(
            attachmentQueue,
            {
              tenantId: identity.tenantId,
              sourceId,
              kind: 'attachment',
              eventId: attachment.eventId,
              messageId: attachment.messageId,
              attachmentRef: attachment.attachmentRef,
            },
            { retryLimit: 3, retryDelay: 60 },
            db,
          );
          await client.query(
            `SELECT core.mailbox_bind_attachment(
            $1::uuid,$2,$3,$4,$5::uuid)`,
            [sourceId, attachment.eventId, attachment.messageId, attachment.attachmentRef, jobId],
          );
          queued += 1;
        }
        await assertOriginalDeadline(client, deadline);
        const nextScan = await queryOne<{ result: { startAfter: string } | null }>(
          client,
          'SELECT core.mailbox_schedule_next_scan($1::uuid,$2::uuid,$3::integer) AS result',
          [sourceId, input.jobId, input.deliveryGeneration],
        );
        // The exclusive queue accepts the next delivery after this one completes.
        // Both acknowledgement and delayed enqueue stay in this transaction.
        if ((await queue.complete(named.name, input.jobId, db)) !== 1) {
          throw new CommandError('stale_attempt', 'scan acknowledgement');
        }
        if (nextScan?.result) {
          await queue.send(
            named.name,
            {
              tenantId: identity.tenantId,
              sourceId,
              kind: 'scan',
            },
            { retryLimit: 3, retryDelay: 60, startAfter: nextScan.result.startAfter },
            db,
          );
        }
        await assertOriginalDeadline(client, deadline);
        const result = {
          sourceId,
          checkpointVersion: checkpoint.result['version'],
          attachmentJobsQueued: queued,
        };
        await client.query(
          `SELECT core.mailbox_record_result(
          $1::uuid,$2,$3::uuid,$4::integer,$5,$6,$7::jsonb)`,
          [
            sourceId,
            'scan',
            input.jobId,
            input.deliveryGeneration,
            requestKey,
            hash,
            JSON.stringify(result),
          ],
        );
        return result;
      });
    },
    async completeAttachment(identity, sourceId, jobId, deliveryGeneration, idempotencyKey) {
      tenant(identity);
      const requestKey = key(idempotencyKey);
      const hash = digest({
        contract: 'mailbox-attachment-v1',
        sourceId,
        jobId,
        deliveryGeneration,
      });
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        await serializeKey(client, identity, sourceId, 'attachment:complete', requestKey);
        const replay = await queryOne<{ result: Record<string, unknown> | null }>(
          client,
          'SELECT core.mailbox_replay_result($1::uuid,$2,$3,$4) AS result',
          [sourceId, 'attachment', requestKey, hash],
        );
        if (replay?.result) return replay.result;
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.mailbox_queue_name($1::uuid,$2) AS name',
          [sourceId, 'attachment'],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'mailbox queue');
        const deadline = await lockedQueueDeadline(client, named.name, jobId, deliveryGeneration);
        const receipt = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.mailbox_confirm_attachment($1::uuid,$2::uuid,$3::integer)
            AS result`,
          [sourceId, jobId, deliveryGeneration],
        );
        if (!receipt?.result) throw new CommandError('not_found', 'attachment receipt');
        await assertOriginalDeadline(client, deadline);
        if ((await queue.complete(named.name, jobId, db)) !== 1) {
          throw new CommandError('stale_attempt', 'attachment acknowledgement');
        }
        await assertOriginalDeadline(client, deadline);
        await client.query(
          `SELECT core.mailbox_record_result(
          $1::uuid,$2,$3::uuid,$4::integer,$5,$6,$7::jsonb)`,
          [
            sourceId,
            'attachment',
            jobId,
            deliveryGeneration,
            requestKey,
            hash,
            JSON.stringify(receipt.result),
          ],
        );
        return receipt.result;
      });
    },
    async admitAttachment(
      identity,
      sourceId,
      jobId,
      deliveryGeneration,
      admission,
      idempotencyKey,
    ) {
      tenant(identity);
      const intake = admission['intake'];
      if (!intake || typeof intake !== 'object' || Array.isArray(intake)) {
        throw new CommandError('validation_failed', 'attachment intake');
      }
      return withQueueTransaction(pool, identity, async (tx) => {
        const { client } = tx;
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.mailbox_queue_name($1::uuid,$2) AS name',
          [sourceId, 'attachment'],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'mailbox queue');
        const deadline = await lockedQueueDeadline(client, named.name, jobId, deliveryGeneration);
        const target = await queryOne<{ result: Record<string, unknown> }>(
          client,
          `SELECT core.mailbox_live_delivery($1::uuid,'attachment',$2::uuid,$3::integer)
            AS result`,
          [sourceId, jobId, deliveryGeneration],
        );
        await client.query(
          `SELECT core.mailbox_claim_owner($1::uuid,'attachment',$2::uuid,$3::integer)`,
          [sourceId, jobId, deliveryGeneration],
        );
        const intakeRecord = intake as Record<string, unknown>;
        if (
          !target?.result ||
          intakeRecord['source'] !== target.result['source'] ||
          intakeRecord['externalEventId'] !== target.result['eventId'] ||
          admission['namespace'] !== target.result['namespace']
        ) {
          throw new CommandError('idempotency_conflict', 'attachment admission identity');
        }
        await client.query(
          `SELECT set_config('agentdb.mailbox_job_id',$1,true),
             set_config('agentdb.mailbox_retry_count',$2,true)`,
          [jobId, String(deliveryGeneration)],
        );
        const result = await admitQueueWorkInTransaction(
          queue,
          tx,
          'processing.admit',
          admission,
          idempotencyKey,
        );
        await assertOriginalDeadline(client, deadline);
        return result;
      });
    },
  };
}
