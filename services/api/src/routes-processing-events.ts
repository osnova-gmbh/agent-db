import { parseRecordProcessingEventRequest } from '@agentdb/contracts';

type Command = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;

export function dispatchProcessingEventsHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
  attemptToken?: string,
): Promise<{ status: number; body: unknown }> | undefined {
  const match = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\/processing-events$/.exec(path);
  if (method === 'POST' && match)
    return command(
      'processing.events.record',
      { executionId: match[1], attemptToken, ...parseRecordProcessingEventRequest(body) },
      201,
    );
  return undefined;
}
