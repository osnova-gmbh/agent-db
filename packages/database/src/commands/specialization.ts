import { queryOne, type SqlClient } from '../sql.js';
export function dispatchSpecializationCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (name !== 'specializations.put') return undefined;
  const payload = { ...input };
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(
    client,
    'SELECT core.cmd_put_agent_specialization($1::jsonb,$2,$3) AS result',
    [JSON.stringify(payload), key, hash],
  ).then((row) => row?.result);
}
export function dispatchSpecializationQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const fn =
    name === 'specializations.lookup'
      ? 'get_agent_specialization'
      : name === 'specializations.catalog'
        ? 'get_agent_specialization_catalog'
        : name === 'specializations.version'
          ? 'get_agent_specialization_version'
          : undefined;
  if (!fn) return undefined;
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb) AS result`, [
    JSON.stringify(input),
  ]).then((row) => row?.result);
}
