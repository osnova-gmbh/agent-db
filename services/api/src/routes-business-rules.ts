import {
  BUSINESS_RULES_BIND_PATH,
  BUSINESS_RULES_EVALUATE_PATH,
  BUSINESS_RULES_PUBLISH_PATH,
  parseBusinessRuleBindRequest,
  parseBusinessRuleEvaluateRequest,
  parseBusinessRulePublishRequest,
} from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;

/**
 * Slice 3B write routes. Publish and bind are idempotent commands; evaluate is a command too
 * because it records deduplicated shadow-hit signals. The ETag GET lives in business-rules-read.ts.
 */
export function dispatchBusinessRulesHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
): Result | undefined {
  if (method !== 'POST') return undefined;
  if (path === BUSINESS_RULES_PUBLISH_PATH)
    return command('businessRules.publish', parseBusinessRulePublishRequest(body), 201);
  if (path === BUSINESS_RULES_BIND_PATH)
    return command('businessRules.bind', parseBusinessRuleBindRequest(body), 200);
  if (path === BUSINESS_RULES_EVALUATE_PATH)
    return command('businessRules.evaluate', parseBusinessRuleEvaluateRequest(body), 200);
  return undefined;
}
