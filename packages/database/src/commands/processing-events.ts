import { queryOne, type SqlClient } from '../sql.js';

export function dispatchProcessingEventsCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (name !== 'processing.events.record') return undefined;
  return queryOne<{ result: unknown }>(
    client,
    'SELECT core.cmd_record_processing_event($1::jsonb,$2,$3) AS result',
    [JSON.stringify(input), key, hash],
  ).then((row) => row?.result);
}
