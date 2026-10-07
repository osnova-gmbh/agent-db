import { parseRecordRuntimeAuditRequest, type RequestIdentity } from '@agentdb/contracts';

type Command = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;

export function dispatchRuntimeAuditHttp(
  method: string,
  path: string,
  body: unknown,
  identity: RequestIdentity,
  command: Command,
): Promise<{ status: number; body: unknown }> | undefined {
  const match = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/audit-events$/.exec(path);
  if (method !== 'POST' || !match) return undefined;
  return command(
    'runtime.audit.record',
    {
      executionId: match[1],
      ...parseRecordRuntimeAuditRequest(body),
      attemptToken: identity.attemptToken,
    },
    201,
  );
}
