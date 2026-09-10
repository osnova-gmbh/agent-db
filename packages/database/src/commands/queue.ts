import { queryOne, type SqlClient } from '../sql.js';

export interface QueueListQuery {
  limit?: number;
  after?: string;
  purpose?: string;
}

export async function listQueueItems(
  client: SqlClient,
  query: QueueListQuery,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ result: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_list_queue_items($1, $2, $3) AS result`,
    [query.limit ?? null, query.after ?? null, query.purpose ?? null],
  );
  return row?.result ?? { items: [] };
}

export async function listDeadLetterWork(
  client: SqlClient,
  query: QueueListQuery,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ result: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_list_dead_letter_work($1, $2, $3) AS result`,
    [query.limit ?? null, query.after ?? null, query.purpose ?? null],
  );
  return row?.result ?? { items: [] };
}

export async function redriveDeadWork(
  client: SqlClient,
  input: {
    workItemId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ result: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_redrive_dead_work($1::uuid, $2, $3) AS result`,
    [input.workItemId, input.idempotencyKey, input.requestHash],
  );
  return row?.result ?? {};
}
