import { queryOne, type SqlClient } from '../sql.js';

const WORKER_COMMANDS: Readonly<Record<string, string>> = {
  'model-spend.reserve': 'cmd_reserve_model_spend',
  'model-spend.settle': 'cmd_settle_model_spend',
  'model-spend.uncertain': 'cmd_mark_model_spend_uncertain',
};

export function dispatchModelSpendCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const payload = { ...input };
  delete payload['idempotencyKey'];
  delete payload['attemptToken'];
  if (name === 'model-spend.reconcile') {
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_reconcile_model_spend($1::jsonb) AS result',
      [JSON.stringify(payload)],
    ).then((row) => row?.result);
  }
  const functionName = WORKER_COMMANDS[name];
  if (!functionName) return undefined;
  const attemptToken = input['attemptToken'];
  if (typeof attemptToken !== 'string' || attemptToken.length === 0)
    throw new Error('validation_failed');
  return queryOne<{ result: unknown }>(
    client,
    `SELECT core.${functionName}($1::jsonb,$2) AS result`,
    [JSON.stringify(payload), attemptToken],
  ).then((row) => row?.result);
}
