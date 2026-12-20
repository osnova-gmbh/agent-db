import { administerPolicy } from './protected-policy.js';
import { queryOne, type SqlClient } from '../sql.js';
const COMMANDS: Readonly<Record<string, string>> = {
  'universal.policy.evaluate': 'cmd_evaluate_universal_policy',
  'universal.policy.evidence': 'cmd_accept_universal_policy_evidence',
  'universal.policy.delegate': 'cmd_delegate_universal_policy',
  'universal.policy.review': 'cmd_review_universal_policy',
};
export function dispatchUniversalPolicyCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  if (
    ['universal.policy.publish', 'universal.policy.bind', 'universal.policy.target'].includes(name)
  )
    return administerPolicy(client, name, input, key, hash);
  const fn = COMMANDS[name];
  if (!fn) return undefined;
  const payload = { ...input };
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,$2,$3) AS result`, [
    JSON.stringify(payload),
    key,
    hash,
  ]).then((row) => row?.result);
}
