import { parseDecideHumanRequest, parseRequestHumanDecisionRequest } from '@agentdb/contracts';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;

export function dispatchHumanDecisionHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
): Result | undefined {
  if (method !== 'POST') return undefined;
  const request = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/human-decisions$/.exec(path);
  if (request) {
    return command(
      'human.decision.request',
      { attemptId: request[1], ...parseRequestHumanDecisionRequest(body) },
      201,
    );
  }
  const decide = /^\/v1\/human-decisions\/([0-9a-f-]{36})\/decide$/.exec(path);
  if (decide) {
    return command(
      'human.decision.record',
      { requestId: decide[1], ...parseDecideHumanRequest(body) },
      200,
    );
  }
  const wake = /^\/v1\/human-decisions\/([0-9a-f-]{36})\/wake$/.exec(path);
  if (wake) return command('human.decision.wake', { requestId: wake[1] }, 200);
  return undefined;
}
