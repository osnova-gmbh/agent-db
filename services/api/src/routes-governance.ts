import {
  parsePutAgentSettingsRequest,
  parseLookupAgentSettingsRequest,
  parseCreateGovernanceSnapshotRequest,
  parsePublishPolicyRequest,
  parseBindPolicyRequest,
  parseEvaluateGovernanceRequest,
  parseGovernanceCoverageRequest,
} from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;
export function dispatchGovernanceHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
  query: Query,
): Result | undefined {
  if (method === 'POST') {
    if (path === '/v1/agent-settings')
      return command('agent.settings.put', parsePutAgentSettingsRequest(body), 200);
    if (path === '/v1/agent-settings/lookup')
      return query('agent.settings.get', parseLookupAgentSettingsRequest(body));
    if (path === '/v1/governance/snapshots')
      return command('governance.snapshot', parseCreateGovernanceSnapshotRequest(body), 201);
    if (path === '/v1/policy-versions')
      return command('policy.publish', parsePublishPolicyRequest(body), 201);
    if (path === '/v1/policy-bindings')
      return command('policy.bind', parseBindPolicyRequest(body), 200);
    const ev = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/governance\/evaluations$/.exec(path);
    if (ev)
      return command(
        'governance.evaluate',
        { executionId: ev[1], ...parseEvaluateGovernanceRequest(body) },
        200,
      );
    const cov = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/governance\/coverage$/.exec(path);
    if (cov)
      return query('governance.coverage', {
        executionId: cov[1],
        ...parseGovernanceCoverageRequest(body),
      });
  }
  if (method === 'GET') {
    const version = /^\/v1\/agent-settings\/versions\/([0-9a-f-]{36})$/.exec(path);
    if (version) return query('agent.settings.version', { settingsVersionId: version[1] });
    const snap = /^\/v1\/governance\/snapshots\/([0-9a-f-]{36})$/.exec(path);
    if (snap) return query('governance.snapshot.get', { snapshotId: snap[1] });
    const worker = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/governance-snapshot$/.exec(path);
    if (worker) return query('governance.worker_snapshot', { attemptId: worker[1] });
    const action = /^\/v1\/actions\/([0-9a-f-]{36})\/governance-snapshot$/.exec(path);
    if (action) return query('governance.action_snapshot', { actionId: action[1] });
  }
  return undefined;
}
