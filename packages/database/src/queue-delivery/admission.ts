import type { Pool } from 'pg';
import type { RequestIdentity } from '@agentdb/application';
import { createCommandPort } from '../commands/dispatch.js';
import { CommandError } from '../sql.js';
import { withQueueTransaction, type QueueTransaction } from './transaction.js';

export type QueueAdmissionCommand = 'queries.accept' | 'processing.admit';

/**
 * Admits tenant work onto the single core.queue. The admission command inserts the ready
 * queue row in the same transaction, so there is nothing left to bind afterwards.
 */
export async function admitQueueWork(
  pool: Pool,
  identity: RequestIdentity,
  command: QueueAdmissionCommand,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  if (identity.scope !== 'tenant' || !idempotencyKey) {
    throw new CommandError('permission_denied', 'tenant admission');
  }
  return withQueueTransaction(pool, identity, (tx) =>
    admitQueueWorkInTransaction(tx, command, input, idempotencyKey),
  );
}

/** The same admission inside an existing transaction (for example a mailbox delivery). */
export async function admitQueueWorkInTransaction(
  { client }: Pick<QueueTransaction, 'client'>,
  command: QueueAdmissionCommand,
  input: Readonly<Record<string, unknown>>,
  idempotencyKey: string,
): Promise<unknown> {
  const result = await createCommandPort(client).execute({
    name: command,
    input: { ...input, idempotencyKey },
  });
  if (!result || typeof result !== 'object') {
    throw new CommandError('validation_failed', 'admission result');
  }
  return result;
}
