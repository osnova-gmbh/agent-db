import { queryOne, type SqlClient } from '../sql.js';

export function dispatchHumanDecisionCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (name === 'human.decision.request' || name === 'human.decision.record') {
    const fn =
      name === 'human.decision.request' ? 'cmd_request_human_decision' : 'cmd_decide_human';
    return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb, $2, $3) AS result`, [
      JSON.stringify(input),
      key,
      hash,
    ]).then((row) => row?.result);
  }
  if (name === 'human.decision.wake') {
    return queryOne<{ result: unknown }>(
      client,
      'SELECT core.cmd_wake_human_decision($1::uuid) AS result',
      [input['requestId']],
    ).then((row) => row?.result);
  }
  return undefined;
}
