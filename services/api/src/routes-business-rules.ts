import { parseBindBusinessRuleRequest, parsePublishBusinessRuleRequest } from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;

/** Slice 3B write routes (publish / bind). Evaluate and the ETag GET are in business-rules-read.ts. */
export function dispatchBusinessRulesHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
): Result | undefined {
  if (method !== 'POST') return undefined;
  if (path === '/v1/business-rules/versions')
    return command('business_rules.publish', parsePublishBusinessRuleRequest(body), 201);
  if (path === '/v1/admin/business-rules/versions')
    return command(
      'business_rules.publish',
      { ...parsePublishBusinessRuleRequest(body), system: true },
      201,
    );
  if (path === '/v1/business-rules/bindings')
    return command('business_rules.bind', parseBindBusinessRuleRequest(body), 200);
  if (path === '/v1/admin/business-rules/bindings')
    return command(
      'business_rules.bind',
      parseBindBusinessRuleRequest(body, { platform: true }),
      200,
    );
  return undefined;
}
