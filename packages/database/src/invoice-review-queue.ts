import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { ApiInvoiceReviewQueuePort, ApiTransactionalQueuePort } from '@agentdb/application';
import { CommandError, queryOne } from './sql.js';
import {
  assertOriginalDeadline,
  lockedQueueDeadline,
  withQueueTransaction,
} from './queue-delivery/transaction.js';

function value(row: { result: Record<string, unknown> } | undefined) {
  if (!row?.result) throw new CommandError('invalid_transition', 'review queue result');
  return row.result;
}
const key = (raw: string) => createHash('sha256').update(raw).digest('hex');
/** Canonical inbox rows and pg-boss delivery changes commit in one transaction. */
export function createApiInvoiceReviewQueue(
  pool: Pool,
  queue: ApiTransactionalQueuePort,
): ApiInvoiceReviewQueuePort {
  return {
    capability: 'api-invoice-review-queue',
    redrive(identity, invocationId, input, idempotencyKey) {
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const args = [
          invocationId,
          input['jobId'],
          input['deliveryGeneration'],
          input['reasonCode'],
          key(idempotencyKey),
        ];
        const staged = value(
          await queryOne(
            client,
            'SELECT core.redrive_invoice_review_invocation($1::uuid,$2::uuid,$3,$4,$5) AS result',
            args,
          ),
        );
        if (staged['replayed'] === true) return staged['result'];
        const name = String(staged['queueName']);
        await queue.ensureQueue(name);
        const job = await queue.send(
          name,
          { tenantId: identity.tenantId, invocationId },
          { retryLimit: 20, retryDelay: 60 },
          db,
        );
        return value(
          await queryOne(
            client,
            'SELECT core.redrive_invoice_review_invocation($1::uuid,$2::uuid,$3,$4,$5,$6::uuid) AS result',
            [...args, job],
          ),
        )['result'];
      });
    },
    submit(identity, input, idempotencyKey) {
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const prepared = value(
          await queryOne(client, 'SELECT core.prepare_invoice_review_invocation($1,$2) AS result', [
            input,
            idempotencyKey,
          ]),
        );
        if (prepared['created'] === false) return prepared['result'];
        const name = String(prepared['queueName']);
        await queue.ensureQueue(name);
        const job = await queue.send(
          name,
          { tenantId: identity.tenantId, invocationId: prepared['invocationId'] },
          { retryLimit: 20, retryDelay: 60 },
          db,
        );
        return value(
          await queryOne(
            client,
            'SELECT core.record_invoice_review_invocation($1,$2::uuid,$3::uuid) AS result',
            [input, prepared['invocationId'], job],
          ),
        );
      });
    },
    claim(identity, route, idempotencyKey) {
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const requestKey = key(idempotencyKey);
        const named = await queryOne<{ name: string }>(
          client,
          'SELECT core.invoice_review_queue_name($1) AS name',
          [route],
        );
        if (!named?.name) throw new CommandError('permission_denied', 'review queue');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,224))', [
          identity.tenantId + ':' + identity.principalId + ':' + named.name + ':' + requestKey,
        ]);
        const replay = await queryOne<{ result: Record<string, unknown> | null }>(
          client,
          'SELECT core.replay_invoice_review_claim($1,$2) AS result',
          [route, requestKey],
        );
        if (replay?.result) return replay.result;
        await queue.ensureQueue(named.name);
        const job = await queue.fetch(named.name, db);
        if (!job) return undefined;
        const deadline = await lockedQueueDeadline(client, named.name, job.id, job.retryCount);
        const result = value(
          await queryOne(
            client,
            'SELECT core.claim_invoice_review_invocation($1,$2::uuid,$3::uuid,$4,$5) AS result',
            [route, job.data['invocationId'], job.id, job.retryCount, requestKey],
          ),
        );
        await assertOriginalDeadline(client, deadline);
        return result;
      });
    },
    mutate(identity, invocationId, kind, input, idempotencyKey) {
      return withQueueTransaction(pool, identity, async ({ client, db }) => {
        const result = value(
          await queryOne(
            client,
            'SELECT core.mutate_invoice_review_delivery($1::uuid,$2::uuid,$3,$4,$5) AS result',
            [invocationId, input['jobId'], input['deliveryGeneration'], kind, key(idempotencyKey)],
          ),
        );
        if (result['replayed'] !== true) {
          const name = String(result['queueName']),
            job = String(input['jobId']);
          const deadline = await lockedQueueDeadline(
            client,
            name,
            job,
            Number(input['deliveryGeneration']),
          );
          const affected =
            kind === 'complete'
              ? await queue.complete(name, job, db)
              : kind === 'retry'
                ? await queue.fail(name, job, db)
                : await queue.touch(name, job, db);
          if (affected !== 1) throw new CommandError('stale_attempt', 'review queue delivery');
          await assertOriginalDeadline(client, deadline);
        }
        return result['result'];
      });
    },
    health(identity, route) {
      return withQueueTransaction(pool, identity, async ({ client }) =>
        value(
          await queryOne(client, 'SELECT core.query_invoice_review_queue_health($1) AS result', [
            route,
          ]),
        ),
      );
    },
  };
}
