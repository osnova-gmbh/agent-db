import { queryOne, type SqlClient } from '../sql.js';
const COMMANDS: Readonly<Record<string, string>> = {
  'agent.settings.put': 'cmd_put_agent_settings',
  'policy.publish': 'cmd_publish_policy',
  'policy.bind': 'cmd_bind_policy',
  'governance.snapshot': 'cmd_create_governance_snapshot',
  'governance.evaluate': 'cmd_evaluate_governance',
  'processing.admit_governed': 'cmd_admit_governed_processing_intake',
  'actions.prepare_governed': 'cmd_prepare_governed_action',
};
const QUERIES: Readonly<Record<string, string>> = {
  'agent.settings.get': 'get_agent_settings',
  'agent.settings.version': 'get_agent_settings_version',
  'governance.snapshot.get': 'get_governance_snapshot',
  'governance.worker_snapshot': 'get_worker_governance_snapshot',
  'governance.action_snapshot': 'get_action_governance_snapshot',
  'governance.coverage': 'get_worker_governance_coverage',
  'governance.material': 'get_governance_material',
};
export function dispatchGovernanceCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  const fn = COMMANDS[name];
  if (!fn) return undefined;
  const payload = { ...input };
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,$2,$3) AS result`, [
    JSON.stringify(payload),
    key,
    hash,
  ]).then((r) => r?.result);
}
export function dispatchGovernanceQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const fn = QUERIES[name];
  if (!fn) return undefined;
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb) AS result`, [
    JSON.stringify(input),
  ]).then((r) => r?.result);
}
